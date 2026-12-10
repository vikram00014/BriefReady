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
  let issueSeq = 1;

  const nextId = () => `ISS-${String(issueSeq++).padStart(3, "0")}`;

  // 1. Contradictions first (highest priority)
  for (const c of params.extractedContradictions) {
    const claimIds = [c.claimIdA, c.claimIdB].filter((x): x is string => Boolean(x));
    const evIds = claimIds.flatMap((cid) => params.claims.find((cl) => cl.id === cid)?.evidenceIds ?? []);
    const firstOffset = evIds.reduce((min, eid) => {
      const span = params.evidence[eid];
      return span ? Math.min(min, span.start) : min;
    }, 999_999);

    const id = nextId();
    dedup.set(`conflict_${id}`, {
      id,
      kind: "contradiction",
      category: "contradiction",
      title: "Conflicting client instructions",
      rationale: c.explanation,
      question: c.suggestedQuestion,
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

  // 2. Unclear / ambiguous claims that need client clarification
  for (const claim of params.claims) {
    if (claim.status !== "unclear" || claim.modality === "excluded") continue;
    const key = normalizeKey(claim.type, claim.statement);
    if (dedup.has(key)) continue;

    const firstOffset = claim.evidenceIds.reduce((min, eid) => {
      const span = params.evidence[eid];
      return span ? Math.min(min, span.start) : min;
    }, 999_999);

    const isTimeOrBudget = claim.type === "timeline" || claim.type === "budget";
    const isOptional = claim.modality === "optional" || claim.modality === "conditional";

    const question =
      claim.type === "timeline"
        ? "What exact target date or milestone do you need this ready by?"
        : claim.type === "budget"
          ? "What is your specific budget range for this project?"
          : isOptional
            ? `Should "${claim.statement}" be included in this launch scope or deferred to a later phase?`
            : `Can you clarify what you expect for "${claim.statement}" (e.g., examples or measurable criteria)?`;

    const suggestedOptions =
      claim.type === "timeline"
        ? ["Within 2 weeks", "Within 1 month", "Specific date (I'll enter it)"]
        : claim.type === "budget"
          ? ["Under ₹25,000", "₹25,000 – ₹50,000", "₹50,000 – ₹1,00,000"]
          : isOptional
            ? ["Defer to Phase 2 (exclude from launch)", "Include in launch scope (update estimate)"]
            : ["Share 2–3 reference examples", "Keep minimal for launch"];

    dedup.set(key, {
      id: nextId(),
      kind: "ambiguity",
      category: key,
      title: claim.statement,
      rationale: claim.ambiguityReason ?? "Wording needs clarification before committing to scope.",
      question,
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
      title: gap.title,
      rationale: gap.rationale,
      question: gap.question,
      suggestedOptions: gap.suggestedOptions ?? [],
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
          (key === "acceptance_criteria" && c.type === "acceptance"))
    );
    if (alreadySatisfiedByText || alreadyConfirmedByClaim) continue;

    dedup.set(key, {
      id: nextId(),
      kind: "missing_decision",
      category: key,
      title: rule.title,
      rationale: rule.rationale,
      question: rule.question,
      suggestedOptions: rule.suggestedOptions,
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
