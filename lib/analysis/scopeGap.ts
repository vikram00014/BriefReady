import { DOMAIN_PROFILES } from "@/lib/profiles";
import type {
  EvidenceSpan,
  ProjectCategory,
  RequirementClaim,
  ScopeIssue,
} from "@/lib/schemas/briefready";

export interface RawIssueInput {
  id: string;
  kind: ScopeIssue["kind"];
  category: string;
  title: string;
  rationale: string;
  question: string;
  suggestedOptions?: string[];
  participatingClaimIds?: string[];
  evidenceIds?: string[];
  firstSourceOffset?: number;
  isContradiction: boolean;
  blocksEstimate: boolean;
  impactsScope: boolean;
  impactsScheduleOrBudget: boolean;
  impactsAcceptance: boolean;
}

/**
 * Explainable scoring formula from Round 1 Proposal & Implementation Spec:
 * +4 active contradiction, +3 blocking dependency, +2 scope impact,
 * +2 budget/schedule impact, +1 acceptance impact.
 */
export function computeIssuePriority(flags: {
  isContradiction: boolean;
  blocksEstimate: boolean;
  impactsScope: boolean;
  impactsScheduleOrBudget: boolean;
  impactsAcceptance: boolean;
}): { score: number; reasons: string[] } {
  let score = 0;
  const reasons: string[] = [];

  if (flags.isContradiction) {
    score += 4;
    reasons.push("Conflicting scope");
  }
  if (flags.blocksEstimate) {
    score += 3;
    reasons.push("Blocks estimate");
  }
  if (flags.impactsScope) {
    score += 2;
    reasons.push("Impacts scope");
  }
  if (flags.impactsScheduleOrBudget) {
    score += 2;
    reasons.push("Impacts timeline/budget");
  }
  if (flags.impactsAcceptance) {
    score += 1;
    reasons.push("Acceptance criteria");
  }

  if (reasons.length === 0) {
    reasons.push("Clarification helpful");
  }

  return { score, reasons };
}

/**
 * Removes leaked internal identifiers (e.g., "Claim C2", "C3", "REQ-001") from user-facing text
 * and cleans up whitespace/punctuation so explanations read naturally.
 */
export function sanitizeUserFacingText(text: string): string {
  return text
    .replace(/\bClaims?\s+C\d+\s+and\s+(?:Claim\s+)?C\d+\b/gi, "Two parts of the request")
    .replace(/\(\s*(?:Claim\s+)?C\d+(?:\s*(?:,|and|vs\.?)\s*(?:Claim\s+)?C\d+)*\s*\)/gi, "")
    .replace(/\bClaim\s+C\d+\b/gi, "one statement")
    .replace(/\bC\d+\s+and\s+C\d+\b/g, "both statements")
    .replace(/\b(?:REQ|ISS|EV)-\d+\b/g, "this item")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.;:?])/g, "$1")
    .trim();
}

function formatNaturalClaimTitle(claim: RequirementClaim): string {
  const cleanStmt = claim.statement.trim().replace(/[.!?]+$/, "");
  const lower = cleanStmt.toLowerCase();
  if (claim.type === "timeline" || /\b(?:soon|quickly|asap|urgent|jaldi|fast\s+delivery)\b/.test(lower)) {
    return "Target delivery timeline";
  }
  if (claim.type === "budget" || /\b(?:affordable|cheap|low[- ]cost|budget[- ]friendly)\b/.test(lower)) {
    return "Budget expectations";
  }
  if (/\b(?:modern|clean|minimal|premium\s+design|professional\s+look)\b/.test(lower) && cleanStmt.length <= 45) {
    return "Visual style direction";
  }
  return cleanStmt.length > 64 ? `${cleanStmt.slice(0, 61).trimEnd()}…` : cleanStmt;
}

function neutralBudgetOptions(sourceText: string): string[] {
  if (/(?:₹|\bINR\b|\bRs\.?\b|\brupees?\b)/i.test(sourceText)) {
    return ["Under ₹25,000", "₹25,000 – ₹50,000", "₹50,000 – ₹1,00,000", "Not decided yet"];
  }
  if (/(?:\$|\bUSD\b|\bdollars?\b)/i.test(sourceText)) {
    return ["Under $1,000", "$1,000 – $3,000", "$3,000 – $10,000", "Not decided yet"];
  }
  return ["Fixed budget (I'll enter it)", "Flexible range (I'll enter it)", "Not decided yet"];
}
function normalizeKey(category: string, title: string): string {
  const c = category.toLowerCase().replace(/[^a-z0-9]+/g, "_");
  if (c.includes("time") || c.includes("dead") || c.includes("launch") || c.includes("date")) return "timeline";
  if (c.includes("budget") || c.includes("cost") || c.includes("price")) return "budget";
  if (c.includes("page")) return "page_scope";
  if (c.includes("catalog") || c.includes("product")) return "catalogue_scope";
  if (c.includes("payment") || c.includes("gateway")) return "payment_provider";
  if (c.includes("ship") || c.includes("fulfil")) return "shipping_fulfilment";
  if (c.includes("host") || c.includes("domain")) return "hosting_domain";
  if (c.includes("content") || c.includes("copy") || c.includes("photo")) return "content_ownership";
  if (c.includes("accept") || c.includes("done") || c.includes("sign")) return "acceptance_criteria";
  if (c.includes("platform") || c.includes("ios") || c.includes("android")) return "target_platforms";
  if (c.includes("revis")) return "revisions";
  if (c.includes("format") || c.includes("deliverable")) return "deliverable_formats";
  return `${c}_${title.toLowerCase().slice(0, 24).replace(/[^a-z0-9]+/g, "_")}`;
}

/**
 * Checks whether a profile gap category should be suppressed for this project (negative-relevance suppression).
 */
function isSuppressedForCategory(category: ProjectCategory, gapKey: string, sourceText: string): boolean {
  if (category === "design") {
    if (["hosting_domain", "shipping_fulfilment", "payment_provider", "catalogue_scope"].includes(gapKey)) {
      return true;
    }
  }
  if (category === "website") {
    if (["shipping_fulfilment", "catalogue_scope"].includes(gapKey)) {
      return true;
    }
  }
  if (
    gapKey === "shipping_fulfilment" &&
    /\b(?:digital[- ]only|ebooks?|pdf\s+downloads?|downloadable|no\s+physical\s+shipping|no\s+online\s+orders?)\b/i.test(
      sourceText
    )
  ) {
    return true;
  }
  if (
    gapKey === "payment_provider" &&
    /\b(?:no\s+online\s+(?:orders?|payments?|checkout)|without\s+payments?)\b/i.test(sourceText)
  ) {
    return true;
  }
  return false;
}

/**
 * Merges LLM-extracted issues, unclear/ambiguous claims, and modular Domain Profile gaps
 * with negative-relevance suppression and deterministic priority ranking.
 */
export function buildPrioritizedIssues(params: {
  category: ProjectCategory;
  sourceText: string;
  claims: RequirementClaim[];
  evidence: Record<string, EvidenceSpan>;
  extractedContradictions: Array<{
    claimIdA?: string;
    claimIdB?: string;
    explanation: string;
    suggestedQuestion: string;
  }>;
  extractedGaps: Array<{
    category: string;
    title: string;
    rationale: string;
    question: string;
    suggestedOptions?: string[];
    blocksEstimate: boolean;
    impactsScope: boolean;
    impactsScheduleOrBudget: boolean;
    impactsAcceptance: boolean;
  }>;
}): ScopeIssue[] {
  const dedup = new Map<string, RawIssueInput>();
  const claimsCoveredByConflict = new Set<string>();
  const conflictPairsSeen = new Set<string>();
  let issueSeq = 1;

  const nextId = () => `ISS-${String(issueSeq++).padStart(3, "0")}`;

  // 1. Contradictions first (highest priority) — deduplicate identical claim pairs and merge their questions
  for (const c of params.extractedContradictions) {
    const claimIds = [c.claimIdA, c.claimIdB].filter((x): x is string => Boolean(x));
    const pairKey = [...claimIds].sort().join("|");
    if (pairKey && conflictPairsSeen.has(pairKey)) continue;
    if (pairKey) conflictPairsSeen.add(pairKey);
    for (const cid of claimIds) claimsCoveredByConflict.add(cid);

    const evIds = claimIds.flatMap((cid) => params.claims.find((cl) => cl.id === cid)?.evidenceIds ?? []);
    const firstOffset = evIds.reduce((min, eid) => {
      const span = params.evidence[eid];
      return span ? Math.min(min, span.start) : min;
    }, 999_999);

    const id = nextId();
    dedup.set(`conflict_${pairKey || id}`, {
      id,
      kind: "contradiction",
      category: "contradiction",
      title: "Conflicting details to resolve",
      rationale: sanitizeUserFacingText(c.explanation),
      question: sanitizeUserFacingText(c.suggestedQuestion),
      suggestedOptions: [],
      participatingClaimIds: claimIds,
      evidenceIds: evIds,
      firstSourceOffset: firstOffset,
      isContradiction: true,
      blocksEstimate: true,
      impactsScope: true,
      impactsScheduleOrBudget: true,
      impactsAcceptance: true,
    });
  }

  // 2. Unclear / ambiguous claims that need client clarification (skip claims already merged into an active conflict)
  for (const claim of params.claims) {
    if (claim.status !== "unclear" || claim.modality === "excluded") continue;
    if (claimsCoveredByConflict.has(claim.id)) continue;
    const key = normalizeKey(claim.type, claim.statement);
    if (dedup.has(key)) continue;

    const firstOffset = claim.evidenceIds.reduce((min, eid) => {
      const span = params.evidence[eid];
      return span ? Math.min(min, span.start) : min;
    }, 999_999);

    const isTimeOrBudget = claim.type === "timeline" || claim.type === "budget";
    const isOptional = claim.modality === "optional" || claim.modality === "conditional";
    const cleanStmt = claim.statement.trim().replace(/[.!?]+$/, "");

    const question =
      claim.type === "timeline"
        ? "What exact target date or timeframe do you need this delivered by?"
        : claim.type === "budget"
          ? "What budget range have you set aside for this project?"
          : isOptional
            ? `Should "${cleanStmt}" be included in this delivery or kept for a later phase?`
            : `What specific outcome or examples do you have in mind for "${cleanStmt}"?`;

    const suggestedOptions =
      claim.type === "timeline"
        ? ["Within 2 weeks", "Within 1 month", "Flexible — open to recommendation"]
        : claim.type === "budget"
          ? neutralBudgetOptions(params.sourceText)
          : isOptional
            ? ["Keep for a later phase (out of current quote)", "Include now (adjust quote & timeline)"]
            : ["I can share 2–3 reference examples", "Keep it simple for the first version"];

    dedup.set(key, {
      id: nextId(),
      kind: "ambiguity",
      category: key,
      title: formatNaturalClaimTitle(claim),
      rationale: sanitizeUserFacingText(
        claim.ambiguityReason ?? "Needs clarification before locking in scope."
      ),
      question: sanitizeUserFacingText(question),
      suggestedOptions,
      participatingClaimIds: [claim.id],
      evidenceIds: claim.evidenceIds,
      firstSourceOffset: firstOffset,
      isContradiction: claim.verificationState === "contradicted",
      blocksEstimate: isTimeOrBudget,
      impactsScope: !isTimeOrBudget,
      impactsScheduleOrBudget: isTimeOrBudget || isOptional,
      impactsAcceptance: claim.type === "acceptance" || claim.type === "non_functional",
    });
  }

  // 3. LLM-identified missing decisions (filtered by negative suppression)
  for (const gap of params.extractedGaps) {
    const key = normalizeKey(gap.category, gap.title);
    if (dedup.has(key)) continue;
    if (isSuppressedForCategory(params.category, key, params.sourceText)) continue;

    dedup.set(key, {
      id: nextId(),
      kind: "missing_decision",
      category: key,
      title: sanitizeUserFacingText(gap.title),
      rationale: sanitizeUserFacingText(gap.rationale),
      question: sanitizeUserFacingText(gap.question),
      suggestedOptions: (gap.suggestedOptions ?? []).map(sanitizeUserFacingText).filter(Boolean),
      participatingClaimIds: [],
      evidenceIds: [],
      firstSourceOffset: 999_999,
      isContradiction: false,
      blocksEstimate: gap.blocksEstimate,
      impactsScope: gap.impactsScope,
      impactsScheduleOrBudget: gap.impactsScheduleOrBudget,
      impactsAcceptance: gap.impactsAcceptance,
    });
  }

  // 4. Deterministic Domain Profile gaps (ensures critical gaps are never missed even if LLM overlooks one)
  const profile = DOMAIN_PROFILES[params.category] ?? DOMAIN_PROFILES.other;
  for (const rule of profile.gaps) {
    const key = normalizeKey(rule.category, rule.title);
    if (dedup.has(key)) continue;
    if (isSuppressedForCategory(params.category, key, params.sourceText)) continue;

    const suppressed = rule.suppressedBy?.some((re) => re.test(params.sourceText)) ?? false;
    if (suppressed) continue;

    const alreadySatisfiedByText = rule.satisfiedBy.some((re) => re.test(params.sourceText));
    const alreadyConfirmedByClaim = params.claims.some(
      (c) =>
        c.status === "confirmed" &&
        ((key === "timeline" && c.type === "timeline") ||
          (key === "budget" && c.type === "budget") ||
          (key === "acceptance_criteria" && c.type === "acceptance") ||
          (key === "page_scope" &&
            /\bpages?\b/i.test(c.statement) &&
            (c.statement.match(/,/g)?.length ?? 0) >= 2))
    );
    if (alreadySatisfiedByText || alreadyConfirmedByClaim) continue;

    dedup.set(key, {
      id: nextId(),
      kind: "missing_decision",
      category: key,
      title: rule.title,
      rationale: rule.rationale,
      question: rule.question,
      suggestedOptions: key === "budget" ? neutralBudgetOptions(params.sourceText) : rule.suggestedOptions,
      participatingClaimIds: [],
      evidenceIds: [],
      firstSourceOffset: 999_999,
      isContradiction: false,
      blocksEstimate: rule.blocksEstimate,
      impactsScope: rule.impactsScope,
      impactsScheduleOrBudget: rule.impactsScheduleOrBudget,
      impactsAcceptance: rule.impactsAcceptance,
    });
  }

  // Score & deterministically sort: score desc -> firstSourceOffset asc -> id asc
  const scored: ScopeIssue[] = Array.from(dedup.values()).map((raw) => {
    const { score, reasons } = computeIssuePriority({
      isContradiction: raw.isContradiction,
      blocksEstimate: raw.blocksEstimate,
      impactsScope: raw.impactsScope,
      impactsScheduleOrBudget: raw.impactsScheduleOrBudget,
      impactsAcceptance: raw.impactsAcceptance,
    });

    return {
      id: raw.id,
      kind: raw.kind,
      category: raw.category,
      title: raw.title,
      rationale: raw.rationale,
      question: raw.question,
      suggestedOptions: raw.suggestedOptions ?? [],
      participatingClaimIds: raw.participatingClaimIds ?? [],
      evidenceIds: raw.evidenceIds ?? [],
      priorityScore: score,
      scoreReasons: reasons,
      firstSourceOffset: raw.firstSourceOffset ?? 999_999,
      state: "open",
    };
  });

  scored.sort(
    (a, b) =>
      b.priorityScore - a.priorityScore ||
      a.firstSourceOffset - b.firstSourceOffset ||
      a.id.localeCompare(b.id)
  );

  return scored;
}
