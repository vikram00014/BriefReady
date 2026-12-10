import {
  applySemanticVerdict,
  locateExactEvidence,
  runDeterministicClaimChecks,
} from "@/lib/analysis/evidenceLock";
import { buildPrioritizedIssues } from "@/lib/analysis/scopeGap";
import {
  type AIProvider,
  type DecisionQuestion,
  OPERATION_DEADLINE_MS,
  defaultGeminiProvider,
} from "@/lib/ai/gemini";
import {
  buildClarificationSystemPrompt,
  buildClarificationUserPrompt,
  buildExtractionSystemPrompt,
  buildExtractionUserPrompt,
} from "@/lib/ai/prompts";
import { inferCategoryHeuristically } from "@/lib/profiles";
import {
  type AnalyzeRequest,
  ClarificationExtractionSchema,
  type ClarifyRequest,
  type EvidenceSpan,
  ExtractionOutputSchema,
  type ProjectRevision,
  type RequirementClaim,
  SCHEMA_VERSION,
  type ScopeGuardianAlert,
  type ScopeIssue,
} from "@/lib/schemas/briefready";
import { createId } from "@/lib/utils";

/**
 * Rejects extreme garbage/repetitive spam before spending provider quota.
 */
export function isExcessivelyRepetitive(text: string): boolean {
  const cleaned = text.trim();
  if (cleaned.length < 40) return false;
  const uniqueChars = new Set(cleaned.replace(/\s+/g, "")).size;
  if (uniqueChars <= 2) return true;

  const words = cleaned.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length >= 25) {
    const uniqueWords = new Set(words).size;
    if (uniqueWords / words.length < 0.08) return true;
  }
  return false;
}

export interface AnalyzePipelineResult {
  revision: ProjectRevision;
}

/**
 * Executes Stages B -> J of the BriefReady Requirement Compiler on server-approved redacted input.
 */
export async function runAnalyzePipeline(
  input: AnalyzeRequest,
  requestId: string,
  provider: AIProvider = defaultGeminiProvider
): Promise<AnalyzePipelineResult> {
  const startedAt = Date.now();
  const deadlineMs = startedAt + OPERATION_DEADLINE_MS;
  const warnings: string[] = [];

  // Stage C: Structured Extraction
  const extracted = await provider.extractStructured({
    schema: ExtractionOutputSchema,
    systemPrompt: buildExtractionSystemPrompt(),
    userPrompt: buildExtractionUserPrompt(input.redactedText, input.categoryOverride),
    deadlineMs,
  });

  const out = extracted.data;
  const inferredCategory = out.inferredCategory ?? inferCategoryHeuristically(input.redactedText);
  const effectiveCategory = input.categoryOverride ?? inferredCategory;

  // Stage D: Deterministic EvidenceLock (UTF-16 spans, numbers, currency, vendors, bounds, polarity)
  const evidence: Record<string, EvidenceSpan> = {};
  const localKeyToClaimId = new Map<string, string>();
  const preliminaryClaims: RequirementClaim[] = [];
  const semanticQuestions: DecisionQuestion[] = [];

  out.claims.forEach((cand, idx) => {
    const claimId = `REQ-${String(idx + 1).padStart(3, "0")}`;
    const evidenceId = `EV-${String(idx + 1).padStart(3, "0")}`;
    localKeyToClaimId.set(cand.localKey, claimId);

    const spanLookup = locateExactEvidence(input.redactedText, cand.exactQuote);
    evidence[evidenceId] = {
      id: evidenceId,
      sourceId: input.sourceId,
      quote:
        spanLookup.occurrenceState !== "not_found"
          ? input.redactedText.slice(spanLookup.start, spanLookup.end)
          : cand.exactQuote,
      start: spanLookup.start,
      end: spanLookup.end,
      representation: "redacted",
      occurrenceState: spanLookup.occurrenceState,
      candidateOffsets: spanLookup.candidateOffsets,
    };

    const det = runDeterministicClaimChecks({
      statement: cand.statement,
      claimType: cand.type,
      suggestedStatus: cand.suggestedStatus,
      modality: cand.modality,
      quote: evidence[evidenceId]!.quote,
      sourceText: input.redactedText,
      occurrenceState: spanLookup.occurrenceState,
      spanStart: spanLookup.start,
      spanEnd: spanLookup.end,
      existingComparator: cand.comparator ?? undefined,
      existingAmbiguityReason: cand.ambiguityReason ?? undefined,
    });

    warnings.push(...det.warnings);

    const claim: RequirementClaim = {
      id: claimId,
      type: cand.type,
      actor: cand.actor,
      statement: cand.statement,
      status: det.status,
      modality: det.modality,
      constraints:
        det.comparator || cand.numericValue || cand.unit || cand.currency || cand.excludedSubject
          ? {
              comparator: det.comparator,
              value: cand.numericValue ?? undefined,
              unit: cand.unit ?? undefined,
              currency: cand.currency ?? undefined,
              excludedSubject: cand.excludedSubject ?? undefined,
            }
          : undefined,
      evidenceIds: [evidenceId],
      provenance: "original_client",
      verificationState: det.verificationState,
      relations: [],
      ambiguityReason: det.ambiguityReason,
      contradictionIds: [],
      userReviewed: false,
      revision: 1,
    };

    preliminaryClaims.push(claim);

    if (det.eligibleForSemanticCheck && spanLookup.occurrenceState !== "not_found") {
      semanticQuestions.push({
        id: claimId,
        statement: claim.statement,
        quote: evidence[evidenceId]!.quote,
      });
    }
  });

  // Stage E: Batched Semantic Verification (Gemini Decision 1, 0 output tokens)
  const verification = await provider.verifyClaimsBatch({
    sourceText: input.redactedText,
    questions: semanticQuestions,
    deadlineMs,
  });

  if (verification.warning) {
    warnings.push(verification.warning);
  }

  let claims = preliminaryClaims.map((claim) => {
    const verdict = verification.verdicts[claim.id] ?? null;
    const evId = claim.evidenceIds[0];
    if (verdict && evId && evidence[evId]) {
      evidence[evId] = {
        ...evidence[evId]!,
        verifierChoice: verdict.choice,
        verifierConfidence: verdict.confidence,
      };
    }
    return applySemanticVerdict(claim, verdict, verification.available);
  });

  // Wire contradiction relations cleanly into the typed relationship graph
  const mappedContradictions = out.contradictions.map((c) => ({
    claimIdA: localKeyToClaimId.get(c.claimKeyA),
    claimIdB: localKeyToClaimId.get(c.claimKeyB),
    explanation: c.explanation,
    suggestedQuestion: c.suggestedQuestion,
  }));

  for (const conflict of mappedContradictions) {
    if (conflict.claimIdA && conflict.claimIdB) {
      claims = claims.map((cl) => {
        if (cl.id === conflict.claimIdA) {
          return {
            ...cl,
            status: "unclear",
            contradictionIds: Array.from(new Set([...cl.contradictionIds, conflict.claimIdB!])),
            relations: [
              ...cl.relations,
              { type: "contradicts", targetId: conflict.claimIdB!, reason: conflict.explanation },
            ],
          };
        }
        if (cl.id === conflict.claimIdB) {
          return {
            ...cl,
            status: "unclear",
            contradictionIds: Array.from(new Set([...cl.contradictionIds, conflict.claimIdA!])),
            relations: [
              ...cl.relations,
              { type: "contradicts", targetId: conflict.claimIdA!, reason: conflict.explanation },
            ],
          };
        }
        return cl;
      });
    }
  }

  // Stage F–I: ScopeGap Intelligence + Domain Profiles + Explainable Ranking
  const issues = buildPrioritizedIssues({
    category: effectiveCategory,
    sourceText: input.redactedText,
    claims,
    evidence,
    extractedContradictions: mappedContradictions,
    extractedGaps: out.missingDecisions,
  });

  const now = new Date().toISOString();
  const revision: ProjectRevision = {
    schemaVersion: SCHEMA_VERSION,
    projectId: createId("proj"),
    revisionId: "rev-1",
    parentRevisionId: null,
    projectTitle: out.projectTitle,
    projectSummary: out.projectSummary,
    category: inferredCategory,
    categoryOverride: input.categoryOverride,
    sources: [
      {
        id: input.sourceId,
        version: 1,
        type: "original_client",
        label: "Original client request",
        originalText: input.redactedText, // Browser replaces with local originalText upon receipt
        redactedText: input.redactedText,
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
    changeSummary: "Initial project review",
    createdAt: now,
    metadata: {
      requestId,
      operationId: input.operationId,
      extractionModel: extracted.model,
      verificationModel: verification.model,
      verificationAvailable: verification.available,
      latencyMs: Date.now() - startedAt,
      attempts: extracted.attempts + (semanticQuestions.length > 0 ? 1 : 0),
      warnings: Array.from(new Set(warnings)),
      mode: verification.available ? "ai_verified" : "ai_unverified",
    },
  };

  return { revision };
}

export interface ClarifyProposalResult {
  operationId: string;
  baseRevisionId: string;
  summary: string;
  resolvedIssueIds: string[];
  addedClaims: RequirementClaim[];
  addedEvidence: Record<string, EvidenceSpan>;
  newIssues: ScopeIssue[];
  contradictedClaimIds: string[];
  scopeAlert: ScopeGuardianAlert | null;
  extractionModel: string;
  verificationAvailable: boolean;
  latencyMs: number;
  warnings: string[];
}

/**
 * Proposes a revision-bound clarification or Scope Guardian change set.
 * Client previews and applies atomically only if baseRevisionId still matches.
 */
export async function runClarifyPipeline(
  input: ClarifyRequest,
  provider: AIProvider = defaultGeminiProvider
): Promise<ClarifyProposalResult> {
  const startedAt = Date.now();
  const deadlineMs = startedAt + OPERATION_DEADLINE_MS;
  const warnings: string[] = [];

  const extracted = await provider.extractStructured({
    schema: ClarificationExtractionSchema,
    systemPrompt: buildClarificationSystemPrompt(),
    userPrompt: buildClarificationUserPrompt({
      mode: input.mode,
      author: input.author,
      targetIssueId: input.targetIssueId,
      redactedClarificationText: input.redactedClarificationText,
      category: input.category,
      existingClaims: input.existingClaims,
      openIssues: input.openIssues,
    }),
    deadlineMs,
  });

  const out = extracted.data;
  const addedEvidence: Record<string, EvidenceSpan> = {};
  const preliminaryClaims: RequirementClaim[] = [];
  const semanticQuestions: DecisionQuestion[] = [];
  const keyToClaimId = new Map<string, string>();

  const baseIdx = input.existingClaims.length + 1;
  out.newOrUpdatedClaims.forEach((cand, idx) => {
    const claimId = `REQ-${String(baseIdx + idx).padStart(3, "0")}`;
    const evidenceId = `EV-${createId("clr")}`;
    keyToClaimId.set(cand.localKey, claimId);

    const spanLookup = locateExactEvidence(input.redactedClarificationText, cand.exactQuote);
    addedEvidence[evidenceId] = {
      id: evidenceId,
      sourceId: input.sourceId,
      quote:
        spanLookup.occurrenceState !== "not_found"
          ? input.redactedClarificationText.slice(spanLookup.start, spanLookup.end)
          : cand.exactQuote,
      start: spanLookup.start,
      end: spanLookup.end,
      representation: "redacted",
      occurrenceState: spanLookup.occurrenceState,
      candidateOffsets: spanLookup.candidateOffsets,
    };

    const det = runDeterministicClaimChecks({
      statement: cand.statement,
      claimType: cand.type,
      suggestedStatus: cand.suggestedStatus,
      modality: cand.modality,
      quote: addedEvidence[evidenceId]!.quote,
      sourceText: input.redactedClarificationText,
      occurrenceState: spanLookup.occurrenceState,
      spanStart: spanLookup.start,
      spanEnd: spanLookup.end,
      existingComparator: cand.comparator ?? undefined,
      existingAmbiguityReason: cand.ambiguityReason ?? undefined,
    });
    warnings.push(...det.warnings);

    // Crucial provenance rule: user_decision stays visibly marked as proposed by builder
    const finalStatus = input.author === "user_decision" ? "unclear" : det.status;

    const claim: RequirementClaim = {
      id: claimId,
      type: cand.type,
      actor: cand.actor,
      statement: cand.statement,
      status: finalStatus,
      modality: det.modality,
      constraints:
        det.comparator || cand.numericValue || cand.unit || cand.currency || cand.excludedSubject
          ? {
              comparator: det.comparator,
              value: cand.numericValue ?? undefined,
              unit: cand.unit ?? undefined,
              currency: cand.currency ?? undefined,
              excludedSubject: cand.excludedSubject ?? undefined,
            }
          : undefined,
      evidenceIds: [evidenceId],
      provenance: input.author,
      verificationState:
        input.author === "user_decision" ? "manually_attested" : det.verificationState,
      relations: input.targetIssueId
        ? [{ type: "clarifies", targetId: input.targetIssueId, reason: "Directly answers open decision" }]
        : [],
      ambiguityReason:
        input.author === "user_decision"
          ? "Proposed by you — awaiting explicit client confirmation."
          : det.ambiguityReason,
      contradictionIds: [],
      userReviewed: true,
      revision: 1,
    };

    preliminaryClaims.push(claim);

    if (
      input.author === "client_clarification" &&
      det.eligibleForSemanticCheck &&
      spanLookup.occurrenceState !== "not_found"
    ) {
      semanticQuestions.push({
        id: claimId,
        statement: claim.statement,
        quote: addedEvidence[evidenceId]!.quote,
      });
    }
  });

  const verification = await provider.verifyClaimsBatch({
    sourceText: input.redactedClarificationText,
    questions: semanticQuestions,
    deadlineMs,
  });

  if (verification.warning) warnings.push(verification.warning);

  const addedClaims = preliminaryClaims.map((claim) => {
    if (claim.provenance === "user_decision") return claim;
    const verdict = verification.verdicts[claim.id] ?? null;
    const evId = claim.evidenceIds[0];
    if (verdict && evId && addedEvidence[evId]) {
      addedEvidence[evId] = {
        ...addedEvidence[evId]!,
        verifierChoice: verdict.choice,
        verifierConfidence: verdict.confidence,
      };
    }
    return applySemanticVerdict(claim, verdict, verification.available);
  });

  const contradictedClaimIds: string[] = [];
  const newIssues: ScopeIssue[] = [];

  for (const conflict of out.contradictionsWithExisting) {
    contradictedClaimIds.push(conflict.existingClaimId);
    const newId = keyToClaimId.get(conflict.newClaimKey);
    newIssues.push({
      id: `ISS-${createId("cfl")}`,
      kind: "contradiction",
      category: "contradiction",
      title: "Conflict with earlier project scope",
      rationale: conflict.explanation,
      question: conflict.suggestedQuestion,
      suggestedOptions: ["Apply the newer instruction", "Keep original agreed scope"],
      participatingClaimIds: [conflict.existingClaimId, ...(newId ? [newId] : [])],
      evidenceIds: [],
      priorityScore: 10,
      scoreReasons: ["Conflicting scope", "Blocks estimate"],
      firstSourceOffset: 0,
      state: "open",
    });
  }

  let scopeAlert: ScopeGuardianAlert | null = null;
  if (out.scopeExpansion.detected && out.scopeExpansion.severity !== "none") {
    scopeAlert = {
      id: createId("guard"),
      sourceId: input.sourceId,
      detectedAt: new Date().toISOString(),
      severity: out.scopeExpansion.severity,
      summary: out.summary,
      addedItems: out.scopeExpansion.addedItems,
      conflictingItems: out.contradictionsWithExisting.map((c) => c.explanation),
      affectedAreas:
        out.scopeExpansion.affectedAreas.length > 0
          ? out.scopeExpansion.affectedAreas
          : ["Development effort", "Project budget", "Delivery timeline"],
      suggestedClientReply:
        out.scopeExpansion.suggestedClientReply ||
        "Thanks for sharing these additional details! Because these items extend our original scope, I will review the extra effort and share an updated timeline and quotation before we proceed.",
    };
  }

  // Only resolve open issues when the client confirmed them (user decisions keep client obligations open)
  const resolvedIssueIds =
    input.author === "client_clarification"
      ? Array.from(
          new Set([
            ...out.resolvedIssueIds,
            ...(input.targetIssueId && input.mode === "answer" ? [input.targetIssueId] : []),
          ])
        )
      : [];

  return {
    operationId: input.operationId,
    baseRevisionId: input.baseRevisionId,
    summary: out.summary,
    resolvedIssueIds,
    addedClaims,
    addedEvidence,
    newIssues,
    contradictedClaimIds: Array.from(new Set(contradictedClaimIds)),
    scopeAlert,
    extractionModel: extracted.model,
    verificationAvailable: verification.available,
    latencyMs: Date.now() - startedAt,
    warnings: Array.from(new Set(warnings)),
  };
}
