import { z } from "zod";

export const SCHEMA_VERSION = "1.0.0" as const;

export const MAX_SOURCE_LENGTH = 12_000;
export const MAX_CLAIMS_PER_RUN = 40;
export const MAX_JSON_BODY_BYTES = 65_536;

export const ProjectCategorySchema = z.enum([
  "website",
  "ecommerce",
  "mobile",
  "design",
  "general_software",
  "other",
]);
export type ProjectCategory = z.infer<typeof ProjectCategorySchema>;

export const SourceTypeSchema = z.enum([
  "original_client",
  "client_clarification",
  "user_decision",
]);
export type SourceType = z.infer<typeof SourceTypeSchema>;

export const ClaimStatusSchema = z.enum(["confirmed", "unclear", "missing"]);
export type ClaimStatus = z.infer<typeof ClaimStatusSchema>;

export const ModalitySchema = z.enum([
  "mandatory",
  "optional",
  "conditional",
  "excluded",
  "unspecified",
]);
export type Modality = z.infer<typeof ModalitySchema>;

export const VerificationStateSchema = z.enum([
  "exact_and_supported",
  "exact_only_unverified",
  "contradicted",
  "insufficient_support",
  "verifier_unavailable",
  "stale_after_edit",
  "manually_attested",
]);
export type VerificationState = z.infer<typeof VerificationStateSchema>;

export const ClaimTypeSchema = z.enum([
  "objective",
  "deliverable",
  "functional",
  "non_functional",
  "constraint",
  "timeline",
  "budget",
  "responsibility",
  "dependency",
  "acceptance",
]);
export type ClaimType = z.infer<typeof ClaimTypeSchema>;

export const ActorSchema = z.enum(["builder", "client", "shared", "third_party", "unspecified"]);
export type Actor = z.infer<typeof ActorSchema>;

export const ConstraintComparatorSchema = z.enum([
  "exact",
  "min",
  "max",
  "approx",
  "tentative",
]);
export type ConstraintComparator = z.infer<typeof ConstraintComparatorSchema>;

export const ConstraintSchema = z.object({
  comparator: ConstraintComparatorSchema.optional(),
  value: z.union([z.number(), z.string()]).optional(),
  unit: z.string().max(40).optional(),
  currency: z.string().max(16).optional(),
  excludedSubject: z.string().max(160).optional(),
});
export type ClaimConstraint = z.infer<typeof ConstraintSchema>;

export const RelationTypeSchema = z.enum([
  "depends_on",
  "contradicts",
  "clarifies",
  "supersedes",
  "excludes",
]);
export type RelationType = z.infer<typeof RelationTypeSchema>;

export const ClaimRelationSchema = z.object({
  type: RelationTypeSchema,
  targetId: z.string().min(1),
  reason: z.string().min(1).max(240),
});
export type ClaimRelation = z.infer<typeof ClaimRelationSchema>;

export const RedactionSegmentSchema = z.object({
  id: z.string(),
  kind: z.enum(["email", "phone", "secret", "credential_url", "identifier", "manual"]),
  placeholder: z.string(),
  originalStart: z.number().int().nonnegative(),
  originalEnd: z.number().int().nonnegative(),
  redactedStart: z.number().int().nonnegative(),
  redactedEnd: z.number().int().nonnegative(),
  originalValue: z.string(),
});
export type RedactionSegment = z.infer<typeof RedactionSegmentSchema>;

export const SourceRecordSchema = z.object({
  id: z.string().min(1),
  version: z.number().int().positive(),
  type: SourceTypeSchema,
  label: z.string().min(1),
  originalText: z.string(),
  redactedText: z.string(),
  redactionSegments: z.array(RedactionSegmentSchema).default([]),
  createdAt: z.string(),
  linkedIssueId: z.string().optional(),
});
export type SourceRecord = z.infer<typeof SourceRecordSchema>;

export const CandidateOffsetSchema = z.object({
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
  preview: z.string(),
});

export const EvidenceSpanSchema = z.object({
  id: z.string().min(1),
  sourceId: z.string().min(1),
  quote: z.string(),
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
  representation: z.enum(["original", "redacted"]),
  occurrenceState: z.enum(["unique", "disambiguated", "ambiguous", "not_found"]),
  candidateOffsets: z.array(CandidateOffsetSchema).optional(),
  verifierChoice: z.enum(["supports", "contradicts", "insufficient"]).optional(),
  verifierConfidence: z.number().min(0).max(1).optional(),
});
export type EvidenceSpan = z.infer<typeof EvidenceSpanSchema>;

export const RequirementClaimSchema = z.object({
  id: z.string().min(1),
  type: ClaimTypeSchema,
  actor: ActorSchema,
  statement: z.string().min(1).max(400),
  status: ClaimStatusSchema,
  modality: ModalitySchema,
  constraints: ConstraintSchema.optional(),
  evidenceIds: z.array(z.string()),
  provenance: SourceTypeSchema,
  verificationState: VerificationStateSchema,
  relations: z.array(ClaimRelationSchema).default([]),
  ambiguityReason: z.string().max(300).optional(),
  contradictionIds: z.array(z.string()).default([]),
  userReviewed: z.boolean().default(false),
  revision: z.number().int().positive().default(1),
  lastEditedAt: z.string().optional(),
});
export type RequirementClaim = z.infer<typeof RequirementClaimSchema>;

export const ScopeIssueKindSchema = z.enum([
  "ambiguity",
  "contradiction",
  "missing_decision",
  "scope_expansion",
]);
export type ScopeIssueKind = z.infer<typeof ScopeIssueKindSchema>;

export const ScopeIssueSchema = z.object({
  id: z.string().min(1),
  kind: ScopeIssueKindSchema,
  category: z.string().min(1).max(80),
  title: z.string().min(1).max(200),
  rationale: z.string().min(1).max(400),
  question: z.string().min(1).max(300),
  suggestedOptions: z.array(z.string().max(120)).max(5).default([]),
  participatingClaimIds: z.array(z.string()).default([]),
  evidenceIds: z.array(z.string()).default([]),
  priorityScore: z.number().int().nonnegative(),
  scoreReasons: z.array(z.string()).default([]),
  firstSourceOffset: z.number().int().nonnegative().default(999_999),
  state: z.enum(["open", "resolved", "not_applicable"]).default("open"),
  resolvedBySourceId: z.string().optional(),
  resolvedAnswer: z.string().optional(),
  resolvedAuthor: SourceTypeSchema.optional(),
  notApplicableReason: z.string().max(200).optional(),
});
export type ScopeIssue = z.infer<typeof ScopeIssueSchema>;

export const ScopeGuardianAlertSchema = z.object({
  id: z.string(),
  sourceId: z.string(),
  detectedAt: z.string(),
  severity: z.enum(["major_expansion", "conflict", "minor_clarification"]),
  summary: z.string(),
  addedItems: z.array(z.string()),
  conflictingItems: z.array(z.string()),
  affectedAreas: z.array(z.string()),
  suggestedClientReply: z.string(),
});
export type ScopeGuardianAlert = z.infer<typeof ScopeGuardianAlertSchema>;

export const AnalysisMetadataSchema = z.object({
  requestId: z.string(),
  operationId: z.string(),
  extractionModel: z.string(),
  verificationModel: z.string().optional(),
  verificationAvailable: z.boolean(),
  latencyMs: z.number().int().nonnegative(),
  attempts: z.number().int().positive(),
  warnings: z.array(z.string()).default([]),
  mode: z.enum(["ai_verified", "ai_partial", "ai_unverified", "manual"]),
});
export type AnalysisMetadata = z.infer<typeof AnalysisMetadataSchema>;

export const ProjectRevisionSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  projectId: z.string(),
  revisionId: z.string(),
  parentRevisionId: z.string().nullable(),
  projectTitle: z.string(),
  summaryEdited: z.boolean().optional(),
  projectSummary: z.string(),
  category: ProjectCategorySchema,
  categoryOverride: ProjectCategorySchema.optional(),
  sources: z.array(SourceRecordSchema),
  evidence: z.record(z.string(), EvidenceSpanSchema),
  claims: z.array(RequirementClaimSchema),
  issues: z.array(ScopeIssueSchema),
  checklistDoneMap: z.record(z.string(), z.boolean()).default({}),
  scopeAlerts: z.array(ScopeGuardianAlertSchema).default([]),
  freeformNotes: z.string().default(""),
  changeSummary: z.string(),
  createdAt: z.string(),
  metadata: AnalysisMetadataSchema.optional(),
});
export type ProjectRevision = z.infer<typeof ProjectRevisionSchema>;

// ============================================================================
// LLM Structured Output Schemas (passed to Gemini via z.toJSONSchema)
// ============================================================================

export const ExtractedClaimCandidateSchema = z.strictObject({
  localKey: z.string().min(1).max(32).describe("Short unique key like C1, C2"),
  type: ClaimTypeSchema.describe("Requirement category"),
  actor: ActorSchema.describe("Who is responsible: builder, client, shared, third_party, or unspecified"),
  statement: z
    .string()
    .min(2)
    .max(300)
    .describe("Concise atomic requirement statement grounded strictly in the client text"),
  suggestedStatus: z
    .enum(["confirmed", "unclear"])
    .describe("confirmed only if explicit and actionable; unclear if vague, subjective, or ambiguous"),
  modality: ModalitySchema.describe(
    "mandatory if clearly required, optional if tentative like 'maybe/later', conditional if 'if budget allows', excluded if explicitly ruled out like 'no online orders'"
  ),
  exactQuote: z
    .string()
    .min(1)
    .max(350)
    .describe("VERBATIM substring copied character-for-character from the client message"),
  comparator: ConstraintComparatorSchema.nullable().describe(
    "exact, min, max, approx, tentative, or null if not a bounded quantity"
  ),
  numericValue: z.string().max(40).nullable().describe("Exact number or date text if stated, else null"),
  unit: z.string().max(40).nullable().describe("Unit like pages, screens, days, products, or null"),
  currency: z.string().max(12).nullable().describe("Currency code or symbol like INR, ₹, USD, $, or null"),
  excludedSubject: z.string().max(140).nullable().describe("If modality is excluded, what is excluded, else null"),
  ambiguityReason: z
    .string()
    .max(240)
    .nullable()
    .describe("Why this wording is ambiguous or needs clarification, else null"),
});

export const ExtractedContradictionSchema = z.strictObject({
  claimKeyA: z.string().min(1).max(32),
  claimKeyB: z.string().min(1).max(32),
  explanation: z.string().min(5).max(300),
  suggestedQuestion: z.string().min(5).max(240),
});

export const ExtractedGapSchema = z.strictObject({
  category: z.string().min(1).max(60).describe("e.g., page_scope, budget, timeline, content_ownership, payment_provider, acceptance_criteria"),
  title: z.string().min(2).max(140),
  rationale: z.string().min(5).max(280),
  question: z.string().min(5).max(240).describe("Plain-language, client-friendly question"),
  suggestedOptions: z
    .array(z.string().max(80))
    .max(4)
    .describe("2 to 4 concise plain-language answer options a non-technical client could click, or empty array"),
  blocksEstimate: z.boolean(),
  impactsScope: z.boolean(),
  impactsScheduleOrBudget: z.boolean(),
  impactsAcceptance: z.boolean(),
});

export const ExtractionOutputSchema = z.strictObject({
  projectTitle: z.string().min(2).max(120).describe("Short neutral editable project title"),
  inferredCategory: ProjectCategorySchema,
  projectSummary: z.string().min(5).max(320).describe("1-2 sentence neutral summary strictly from stated facts"),
  claims: z.array(ExtractedClaimCandidateSchema).max(MAX_CLAIMS_PER_RUN),
  contradictions: z.array(ExtractedContradictionSchema).max(10),
  missingDecisions: z.array(ExtractedGapSchema).max(12),
});
export type ExtractionOutput = z.infer<typeof ExtractionOutputSchema>;

export const ClarificationExtractionSchema = z.strictObject({
  summary: z.string().min(3).max(260),
  resolvedIssueIds: z.array(z.string()).max(10),
  newOrUpdatedClaims: z.array(ExtractedClaimCandidateSchema).max(15),
  contradictionsWithExisting: z
    .array(
      z.strictObject({
        existingClaimId: z.string(),
        newClaimKey: z.string(),
        explanation: z.string().max(260),
        suggestedQuestion: z.string().max(220),
      })
    )
    .max(8),
  scopeExpansion: z.strictObject({
    detected: z.boolean(),
    severity: z.enum(["none", "minor_clarification", "conflict", "major_expansion"]),
    addedItems: z.array(z.string().max(160)).max(10),
    affectedAreas: z.array(z.string().max(100)).max(8),
    suggestedClientReply: z.string().max(600),
  }),
});
export type ClarificationExtraction = z.infer<typeof ClarificationExtractionSchema>;

// ============================================================================
// API Route Contracts (Strict untrusted-input validation)
// ============================================================================

export const AnalyzeRequestSchema = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    operationId: z.string().min(4).max(80),
    sourceId: z.string().min(2).max(80),
    redactedText: z
      .string()
      .transform((s) => s.replace(/\r\n/g, "\n"))
      .refine((s) => s.trim().length > 0, "Project request cannot be empty.")
      .refine((s) => s.length <= MAX_SOURCE_LENGTH, `Request exceeds ${MAX_SOURCE_LENGTH} character limit.`),
    categoryOverride: ProjectCategorySchema.optional(),
  })
  .strict();
export type AnalyzeRequest = z.infer<typeof AnalyzeRequestSchema>;

export const ClarifyRequestSchema = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    operationId: z.string().min(4).max(80),
    baseRevisionId: z.string().min(2).max(80),
    mode: z.enum(["answer", "scope_check"]).default("answer"),
    author: z.enum(["client_clarification", "user_decision"]),
    targetIssueId: z.string().min(1).max(80).optional(),
    sourceId: z.string().min(2).max(80),
    redactedClarificationText: z
      .string()
      .transform((s) => s.replace(/\r\n/g, "\n"))
      .refine((s) => s.trim().length > 0, "Clarification message cannot be empty.")
      .refine((s) => s.length <= 6_000, "Clarification exceeds 6,000 character limit."),
    category: ProjectCategorySchema,
    existingClaims: z
      .array(
        z.object({
          id: z.string(),
          type: ClaimTypeSchema,
          actor: ActorSchema,
          statement: z.string().max(400),
          status: ClaimStatusSchema,
          modality: ModalitySchema,
        })
      )
      .max(MAX_CLAIMS_PER_RUN),
    openIssues: z
      .array(
        z.object({
          id: z.string(),
          kind: ScopeIssueKindSchema,
          category: z.string(),
          title: z.string().max(200),
          question: z.string().max(300),
        })
      )
      .max(20),
  })
  .strict();
export type ClarifyRequest = z.infer<typeof ClarifyRequestSchema>;

export interface ApiErrorEnvelope {
  ok: false;
  requestId: string;
  code:
    | "INVALID_INPUT"
    | "PAYLOAD_TOO_LARGE"
    | "RATE_LIMITED"
    | "SAFETY_BLOCK"
    | "AUTH_ERROR"
    | "PROVIDER_UNAVAILABLE"
    | "TIMEOUT";
  message: string;
  retryAfterSeconds?: number;
  allowManualFallback: boolean;
}
