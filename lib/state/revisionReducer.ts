import type { ClarifyProposalResult } from "@/lib/ai/pipeline";
import { buildPrioritizedIssues } from "@/lib/analysis/scopeGap";
import { extractLocalCandidates } from "@/lib/analysis/localReview";
import { inferCategoryHeuristically } from "@/lib/profiles";
import { mapRedactedSpanToOriginal } from "@/lib/privacy/redactor";
import {
  type EvidenceSpan,
  type ProjectCategory,
  type ProjectRevision,
  type RedactionSegment,
  type RequirementClaim,
  SCHEMA_VERSION,
  type SourceRecord,
} from "@/lib/schemas/briefready";
import { createId } from "@/lib/utils";

export interface WorkspaceHistoryState {
  past: ProjectRevision[];
  present: ProjectRevision | null;
  future: ProjectRevision[];
  activeOperationId: string | null;
}

export const INITIAL_HISTORY_STATE: WorkspaceHistoryState = {
  past: [],
  present: null,
  future: [],
  activeOperationId: null,
};

/**
 * Restores browser-only originalText & redactionSegments onto a server-returned revision
 * and maps redacted UTF-16 evidence offsets back to local original offsets when boundaries are exact.
 */
export function hydrateLocalOriginalSource(
  serverRevision: ProjectRevision,
  localOriginalText: string,
  segments: RedactionSegment[]
): ProjectRevision {
  const firstSource = serverRevision.sources[0];
  if (!firstSource) return serverRevision;

  const updatedSource: SourceRecord = {
    ...firstSource,
    originalText: localOriginalText,
    redactionSegments: segments,
  };

  const mappedEvidence: Record<string, EvidenceSpan> = {};
  for (const [id, ev] of Object.entries(serverRevision.evidence)) {
    if (ev.sourceId === firstSource.id && ev.occurrenceState !== "not_found" && segments.length > 0) {
      const mapped = mapRedactedSpanToOriginal(ev.start, ev.end, segments);
      if (mapped) {
        mappedEvidence[id] = {
          ...ev,
          start: mapped.start,
          end: mapped.end,
          quote: localOriginalText.slice(mapped.start, mapped.end),
          representation: "original",
        };
        continue;
      }
    } else if (ev.sourceId === firstSource.id && ev.occurrenceState !== "not_found" && firstSource.redactedText === localOriginalText) {
      mappedEvidence[id] = {
        ...ev,
        representation: "original",
      };
      continue;
    }
    mappedEvidence[id] = ev;
  }

  return {
    ...serverRevision,
    sources: [updatedSource, ...serverRevision.sources.slice(1)],
    evidence: mappedEvidence,
  };
}

/**
 * Creates a clean Manual Review revision when AI is unavailable or user selects Manual Review directly.
 */
export function createManualRevision(originalText: string, categoryOverride?: ProjectCategory): ProjectRevision {
  const now = new Date().toISOString();
  const sourceId = createId("src");
  const category = categoryOverride ?? inferCategoryHeuristically(originalText);
  const { claims, evidence } = extractLocalCandidates(originalText, sourceId);

  const issues = buildPrioritizedIssues({
    category,
    sourceText: originalText,
    claims,
    evidence,
    extractedContradictions: [],
    extractedGaps: [],
  });

  return {
    schemaVersion: SCHEMA_VERSION,
    projectId: createId("proj"),
    revisionId: "rev-1",
    parentRevisionId: null,
    projectTitle: "Untitled Project Scope (Manual Review)",
    projectSummary: "",
    category,
    categoryOverride,
    sources: [
      {
        id: sourceId,
        version: 1,
        type: "original_client",
        label: "Original client request",
        originalText,
        redactedText: originalText,
        redactionSegments: [],
        createdAt: now,
      },
    ],
    evidence,
    claims,
    issues,
    checklistDoneMap: {},
    scopeAlerts: [],
    freeformNotes: "",
    changeSummary: "Opened in Manual Review mode",
    createdAt: now,
    metadata: {
      requestId: createId("man"),
      operationId: createId("op"),
      extractionModel: "manual",
      verificationAvailable: false,
      latencyMs: 0,
      attempts: 1,
      warnings: ["Manual Review mode — add or attest requirements directly from the source text."],
      mode: "manual",
    },
  };
}

function nextRevisionId(current: ProjectRevision): string {
  const match = /^rev-(\d+)$/.exec(current.revisionId);
  const num = match ? Number(match[1]) + 1 : 2;
  return `rev-${num}`;
}

export function pushRevision(
  state: WorkspaceHistoryState,
  nextPresent: ProjectRevision
): WorkspaceHistoryState {
  return {
    ...state,
    past: state.present ? [...state.past.slice(-24), state.present] : state.past,
    present: nextPresent,
    future: [],
  };
}

export function undoRevision(state: WorkspaceHistoryState): WorkspaceHistoryState {
  if (state.past.length === 0 || !state.present) return state;
  const previous = state.past[state.past.length - 1]!;
  return {
    ...state,
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future],
  };
}

export function redoRevision(state: WorkspaceHistoryState): WorkspaceHistoryState {
  if (state.future.length === 0 || !state.present) return state;
  const next = state.future[0]!;
  return {
    ...state,
    past: [...state.past, state.present],
    present: next,
    future: state.future.slice(1),
  };
}

/**
 * Edits a claim statement or status. Invalidates stale AI verification immediately when statement changes.
 */
export function editClaimInRevision(
  current: ProjectRevision,
  claimId: string,
  patch: {
    statement?: string;
    status?: RequirementClaim["status"];
    modality?: RequirementClaim["modality"];
    actor?: RequirementClaim["actor"];
    attestManually?: boolean;
  }
): ProjectRevision {
  const now = new Date().toISOString();
  const claims = current.claims.map((cl) => {
    if (cl.id !== claimId) return cl;
    const textChanged = patch.statement !== undefined && patch.statement.trim() !== cl.statement.trim();

    let verificationState = cl.verificationState;
    let status = patch.status ?? cl.status;

    if (patch.attestManually) {
      verificationState = "manually_attested";
    } else if (textChanged || (patch.actor !== undefined && patch.actor !== cl.actor) ||
      (patch.modality !== undefined && patch.modality !== cl.modality) ||
      (patch.status !== undefined && patch.status !== cl.status)) {
      verificationState = "stale_after_edit";
      // Editing a confirmed claim invalidates prior AI verification pending re-review
      if (status === "confirmed") {
        status = "unclear";
      }
    }

    return {
      ...cl,
      constraints: textChanged ? undefined : cl.constraints,
      statement: patch.statement !== undefined ? patch.statement.trim() : cl.statement,
      status: cl.provenance === "user_decision" ? "unclear" : status,
      modality: patch.modality ?? cl.modality,
      actor: patch.actor ?? cl.actor,
      verificationState,
      userReviewed: true,
      revision: cl.revision + 1,
      lastEditedAt: now,
    };
  });

  return {
    ...current,
    revisionId: nextRevisionId(current),
    parentRevisionId: current.revisionId,
    claims,
    changeSummary: "Edited requirement",
    createdAt: now,
  };
}

/**
 * Adds a manual claim anchored to an optional user-selected source quote (used in Manual Review or quick-add).
 */
export function addManualClaimToRevision(
  current: ProjectRevision,
  params: {
    statement: string;
    type: RequirementClaim["type"];
    actor: RequirementClaim["actor"];
    modality: RequirementClaim["modality"];
    provenance: RequirementClaim["provenance"];
    quote?: string;
  }
): ProjectRevision {
  const now = new Date().toISOString();
  const primarySource = current.sources[0];
  const claimId = createId("REQ");
  const evidence = { ...current.evidence };
  const evidenceIds: string[] = [];

  if (params.quote && params.quote.trim() && primarySource) {
    const q = params.quote.trim();
    const idx = primarySource.originalText.indexOf(q);
    if (idx !== -1) {
      const evId = `EV-${createId("man")}`;
      evidence[evId] = {
        id: evId,
        sourceId: primarySource.id,
        quote: q,
        start: idx,
        end: idx + q.length,
        representation: "original",
        occurrenceState: primarySource.originalText.indexOf(q, idx + 1) < 0 ? "unique" : "ambiguous",
      };
      evidenceIds.push(evId);
    }
  }

  const newClaim: RequirementClaim = {
    id: claimId,
    type: params.type,
    actor: params.actor,
    statement: params.statement.trim(),
    status: params.provenance === "user_decision" ? "unclear" : "confirmed",
    modality: params.modality,
    evidenceIds,
    provenance: params.provenance,
    verificationState: "manually_attested",
    relations: [],
    contradictionIds: [],
    userReviewed: true,
    revision: 1,
    lastEditedAt: now,
  };

  return {
    ...current,
    revisionId: nextRevisionId(current),
    parentRevisionId: current.revisionId,
    evidence,
    claims: [...current.claims, newClaim],
    changeSummary: `Added ${params.provenance === "user_decision" ? "your suggestion" : "requirement"}`,
    createdAt: now,
  };
}

/**
 * Applies a reviewed clarification / Scope Guardian proposal atomically.
 * Returns null if baseRevisionId no longer matches (stale-response rejection).
 */
export function applyClarificationToRevision(
  current: ProjectRevision,
  proposal: ClarifyProposalResult,
  newSource: SourceRecord
): ProjectRevision | null {
  if (proposal.baseRevisionId !== current.revisionId || current.sources.some(s => s.id === newSource.id) ||
      proposal.addedClaims.some(c => current.claims.some(existing => existing.id === c.id)) ||
      Object.keys(proposal.addedEvidence).some(id => Object.hasOwn(current.evidence, id))) {
    return null;
  }

  const now = new Date().toISOString();
  const contradictedSet = new Set(proposal.contradictedClaimIds);
  const resolvedSet = new Set(proposal.resolvedIssueIds);

  // Downgrade any existing claim contradicted by the newer client reply while keeping its original quote visible!
  const updatedClaims = current.claims.map((cl) => {
    if (!contradictedSet.has(cl.id)) return cl;
    return {
      ...cl,
      status: "unclear" as const,
      verificationState: "contradicted" as const,
      ambiguityReason: "Contradicted by a subsequent clarification — resolve which instruction governs launch.",
      revision: cl.revision + 1,
      lastEditedAt: now,
    };
  });

  // Hydrate new evidence spans to local original text if no redaction segments or exact map exists
  const mergedEvidence: Record<string, EvidenceSpan> = { ...current.evidence };
  for (const [id, ev] of Object.entries(proposal.addedEvidence)) {
    if (ev.occurrenceState !== "not_found" && newSource.redactionSegments.length > 0) {
      const mapped = mapRedactedSpanToOriginal(ev.start, ev.end, newSource.redactionSegments);
      if (mapped) {
        mergedEvidence[id] = {
          ...ev,
          start: mapped.start,
          end: mapped.end,
          quote: newSource.originalText.slice(mapped.start, mapped.end),
          representation: "original",
        };
        continue;
      }
    } else if (ev.occurrenceState !== "not_found" && newSource.redactedText === newSource.originalText) {
      mergedEvidence[id] = { ...ev, representation: "original" };
      continue;
    }
    mergedEvidence[id] = ev;
  }

  const updatedIssues = current.issues.map((iss) => {
    if (!resolvedSet.has(iss.id)) return iss;
    return {
      ...iss,
      state: "resolved" as const,
      resolvedBySourceId: newSource.id,
      resolvedAnswer: newSource.originalText,
      resolvedAuthor: newSource.type,
    };
  });

  return {
    ...current,
    revisionId: nextRevisionId(current),
    parentRevisionId: current.revisionId,
    sources: [...current.sources, newSource],
    evidence: mergedEvidence,
    claims: [...updatedClaims, ...proposal.addedClaims],
    issues: [...proposal.newIssues, ...updatedIssues],
    scopeAlerts: proposal.scopeAlert ? [proposal.scopeAlert, ...current.scopeAlerts] : current.scopeAlerts,
    changeSummary: proposal.summary || "Applied clarification update",
    createdAt: now,
  };
}

/**
 * Fallback manual clarification application when AI is offline.
 */
export function applyManualClarificationToRevision(
  current: ProjectRevision,
  params: {
    issueId: string;
    answerText: string;
    confirmedAnswer?: boolean;
    author: "client_clarification" | "user_decision";
  }
): ProjectRevision {
  const now = new Date().toISOString();
  const issue = current.issues.find((i) => i.id === params.issueId);
  const sourceId = createId("src");
  const newSource: SourceRecord = {
    id: sourceId,
    version: current.sources.length + 1,
    type: params.author,
    label:
      params.author === "client_clarification"
        ? `Client reply (${issue?.title ?? "clarification"})`
        : `Builder decision (${issue?.title ?? "note"})`,
    originalText: params.answerText.trim(),
    redactedText: params.answerText.trim(),
    redactionSegments: [],
    createdAt: now,
    linkedIssueId: params.issueId,
  };

  const evId = `EV-${createId("clr")}`;
  const ev: EvidenceSpan = {
    id: evId,
    sourceId,
    quote: params.answerText.trim(),
    start: 0,
    end: params.answerText.trim().length,
    representation: "original",
    occurrenceState: "unique",
  };

  const inferredType: RequirementClaim["type"] =
    issue?.category === "timeline"
      ? "timeline"
      : issue?.category === "budget"
        ? "budget"
        : issue?.category === "acceptance_criteria"
          ? "acceptance"
          : issue?.category === "content_ownership" || issue?.category === "hosting_domain"
            ? "responsibility"
            : "deliverable";

  const claimId = createId("REQ");
  const newClaim: RequirementClaim = {
    id: claimId,
    type: inferredType,
    actor: "unspecified",
    statement: `${issue ? `${issue.title}: ` : ""}${params.answerText.trim()}`,
    status: "unclear",
    modality: "mandatory",
    evidenceIds: [evId],
    provenance: params.author,
    verificationState: "manually_attested",
    relations: issue
      ? [{ type: "clarifies", targetId: issue.id, reason: "Manually recorded clarification" }]
      : [],
    ambiguityReason:
      params.author === "user_decision"
        ? "Proposed by you — awaiting client confirmation."
        : undefined,
    contradictionIds: [],
    userReviewed: true,
    revision: 1,
    lastEditedAt: now,
  };

  const updatedIssues = current.issues.map((iss) => {
    if (iss.id !== params.issueId) return iss;
    if (params.author === "user_decision" || !params.confirmedAnswer) return iss;
    return {
      ...iss,
      state: "resolved" as const,
      resolvedBySourceId: sourceId,
      resolvedAnswer: params.answerText.trim(),
      resolvedAuthor: params.author,
    };
  });

  return {
    ...current,
    revisionId: nextRevisionId(current),
    parentRevisionId: current.revisionId,
    sources: [...current.sources, newSource],
    evidence: { ...current.evidence, [evId]: ev },
    claims: [...current.claims, newClaim],
    issues: updatedIssues,
    changeSummary: `Recorded ${params.author === "client_clarification" ? "client reply" : "builder proposal"} for ${issue?.title ?? params.issueId}`,
    createdAt: now,
  };
}
