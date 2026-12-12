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
  ProviderError,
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
  provider: AIProvider = defaultGeminiProvider,
  signal?: AbortSignal
): Promise<AnalyzePipelineResult> {
  const startedAt = Date.now();
  const deadlineMs = startedAt + OPERATION_DEADLINE_MS;
  const warnings: string[] = [];

  // Stage C: Structured Extraction
  const extracted = await provider.extractStructured({
    schema: ExtractionOutputSchema,
    systemPrompt: buildExtractionSystemPrompt(),
    userPrompt: buildExtractionUserPrompt(input.redactedText, input.categoryOverride),
    signal,
    deadlineMs: deadlineMs - 5_000,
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
    if (localKeyToClaimId.has(cand.localKey)) throw new ProviderError("MALFORMED_OUTPUT", "Duplicate requirement key.");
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
        det.comparator || cand.numericValue != null || cand.unit || cand.currency || cand.excludedSubject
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
        fields: { actor: claim.actor, type: claim.type, modality: claim.modality, constraints: claim.constraints },
        quote: evidence[evidenceId]!.quote,
      });
    }
  });

  // Stage E: Batched Semantic Verification (Gemini Decision 1, 0 output tokens)
  const verification = await provider.verifyClaimsBatch({
    sourceText: input.redactedText,
    signal,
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
    if (!conflict.claimIdA || !conflict.claimIdB || conflict.claimIdA === conflict.claimIdB) throw new ProviderError("MALFORMED_OUTPUT", "Invalid conflict reference.");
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
    projectTitle: `${effectiveCategory.replaceAll("_", " ")} project`,
    projectSummary: claims.filter(c => c.status === "confirmed" && c.modality === "mandatory" && c.type === "objective").map(c => c.statement).join(". "),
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
      mode: !semanticQuestions.length || !verification.available ? "ai_unverified" :
        semanticQuestions.every(q => verification.verdicts[q.id]) ? "ai_verified" : "ai_partial",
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
  provider: AIProvider = defaultGeminiProvider,
  signal?: AbortSignal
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
    signal,
    deadlineMs: deadlineMs - 5_000,
  });

  const out = extracted.data;
  const addedEvidence: Record<string, EvidenceSpan> = {};
  const preliminaryClaims: RequirementClaim[] = [];
  const semanticQuestions: DecisionQuestion[] = [];
  const keyToClaimId = new Map<string, string>();

  out.newOrUpdatedClaims.forEach((cand) => {
    const claimId = createId("REQ");
    const evidenceId = `EV-${createId("clr")}`;
    if (keyToClaimId.has(cand.localKey)) throw new ProviderError("MALFORMED_OUTPUT", "Duplicate clarification key.");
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
        det.comparator || cand.numericValue != null || cand.unit || cand.currency || cand.excludedSubject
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
      relations: [],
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
        fields: { actor: claim.actor, type: claim.type, modality: claim.modality, constraints: claim.constraints },
        quote: addedEvidence[evidenceId]!.quote,
      });
    }
  });

  // Check explicit terms independently. An extractor can miss a resolved ID
  // when another part of the same reply changes the agreed scope.
  const hasTerm = (category: string) => (category === "budget" || category === "timeline") &&
    preliminaryClaims.some(claim => claim.type === category && claim.modality === "mandatory");
  const candidateIssues = input.author === "client_clarification" ? input.openIssues.filter(issue =>
    input.targetIssueId ? issue.id === input.targetIssueId : out.resolvedIssueIds.includes(issue.id) || hasTerm(issue.category)) : [];
  candidateIssues.forEach((issue, index) => semanticQuestions.push({
    id: `answer_${index}`, statement: issue.question, issueQuestion: issue.question, quote: input.redactedClarificationText
  }));
  const verification = await provider.verifyClaimsBatch({
    sourceText: input.redactedClarificationText,
    signal,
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
    if (!input.existingClaims.some(c => c.id === conflict.existingClaimId) || !keyToClaimId.has(conflict.newClaimKey))
      throw new ProviderError("MALFORMED_OUTPUT", "Invalid clarification conflict reference.");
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

  const conflictedIds = new Set(newIssues.flatMap(issue => issue.participatingClaimIds));
  for (const claim of addedClaims) {
    if (conflictedIds.has(claim.id)) {
      claim.status = "unclear";
      claim.verificationState = "contradicted";
    }
  }
  const checked = addedClaims.filter(c => c.status === "confirmed" && c.verificationState === "exact_and_supported");
  const conflictTypes = new Set([...input.existingClaims, ...addedClaims]
    .filter(claim => conflictedIds.has(claim.id)).map(claim => claim.type));
  const resolvedIssueIds = !verification.available ? [] : candidateIssues
    .filter((issue, index) => {
      if (verification.verdicts[`answer_${index}`]?.choice !== "supports") return false;
      if (!newIssues.length && !hasTerm(issue.category)) return true;
      // Keep ambiguous links blocked. A verified price can settle a budget
      // question despite a separate deadline conflict, and vice versa.
      if (issue.kind === "contradiction" || !hasTerm(issue.category)) return false;
      return checked.some(claim => claim.type === issue.category && claim.modality === "mandatory" &&
        !conflictTypes.has(claim.type));
    })
    .map(issue => issue.id);
  const summary = `${addedClaims.length} requirements reviewed. ${resolvedIssueIds.length} decisions settled.`;
  let scopeAlert: ScopeGuardianAlert | null = null;
  if (out.scopeExpansion.detected && out.scopeExpansion.severity !== "none" && (checked.length || newIssues.length)) {
    scopeAlert = {
      id: createId("guard"), sourceId: input.sourceId, detectedAt: new Date().toISOString(),
      severity: out.scopeExpansion.severity, summary: "Review this follow-up against the agreed scope.",
      addedItems: checked.filter(c => c.modality === "mandatory").map(c => c.statement),
      conflictingItems: addedClaims.filter(c => conflictedIds.has(c.id)).map(c => c.statement),
      affectedAreas: [], suggestedClientReply: "Thanks for the update. Let’s confirm which items belong in the agreed scope before revising the estimate."
    };
  }

  return {
    operationId: input.operationId,
    baseRevisionId: input.baseRevisionId,
    summary,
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
