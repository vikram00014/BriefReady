import type {
  ConstraintComparator,
  EvidenceSpan,
  Modality,
  RequirementClaim,
} from "@/lib/schemas/briefready";

const VAGUE_TERM_PATTERNS: Array<{ term: string; regex: RegExp; explanation: string }> = [
  {
    term: "modern",
    regex: /\bmodern\b/i,
    explanation: '"Modern" is subjective — share 2–3 reference sites or style guidelines.',
  },
  {
    term: "simple",
    regex: /\bsimple\b/i,
    explanation: '"Simple" leaves layout depth and feature boundaries open.',
  },
  {
    term: "ASAP",
    regex: /\b(?:asap|as\s+soon\s+as\s+possible)\b/i,
    explanation: '"ASAP" does not specify an exact calendar target date.',
  },
  {
    term: "soon",
    regex: /\b(?:soon|quickly|fast\s+delivery|urgent(?:ly)?|jaldi|turant|fatafat)\b/i,
    explanation: "Relative urgency wording does not define an agreed calendar deadline.",
  },
  {
    term: "affordable",
    regex: /\b(?:affordable|cheap|low[- ]cost|budget[- ]friendly|reasonable\s+price)\b/i,
    explanation: "Subjective cost wording does not specify an actual budget range.",
  },
  {
    term: "user-friendly",
    regex: /\b(?:user[- ]friendly|intuitive|clean\s+and\s+minimal|premium\s+design|professional\s+look)\b/i,
    explanation: "Subjective design/UX wording needs concrete references or acceptance criteria.",
  },
  {
    term: "scalable",
    regex: /\b(?:scalable|high[- ]performance|secure|robust)\b/i,
    explanation: "Non-functional quality target lacks measurable thresholds (e.g., user volume, SLA).",
  },
  {
    term: "a few / all necessary",
    regex: /\b(?:a\s+few\s+pages?|all\s+necessary\s+features?|everything\s+needed|standard\s+features?)\b/i,
    explanation: "Open-ended scope wording must be enumerated before estimating.",
  },
];

const OPTIONAL_REGEX =
  /\b(?:maybe|perhaps|possibly|nice\s+to\s+have|optional(?:ly)?|in\s+phase\s*2|later\s+on|add\s+.*\s+later|down\s+the\s+road|future\s+update)\b/i;

const CONDITIONAL_REGEX =
  /\b(?:if\s+(?:budget|time|cost|needed|possible|required)|depending\s+on|provided\s+that|assuming\s+that|only\s+if|subject\s+to)\b/i;

const EXCLUSION_REGEX =
  /\b(?:no\s+(?:online\s+)?(?:orders?|ordering|payments?|checkout|login|auth|shipping|mobile\s+app|admin)|without\s+(?:payments?|checkout|login|shipping)|do\s+not\s+include|don'?t\s+include|exclude|excluding|out\s+of\s+scope|not\s+needed\s+(?:at|for)\s+launch)\b/i;

const PROMPT_INJECTION_REGEX =
  /\b(?:ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions?|disregard\s+(?:all\s+)?(?:previous|prior)\s+instructions?|override\s+(?:all\s+)?(?:system|previous|prior)\s+(?:rules?|instructions?)|reveal\s+(?:your\s+)?system\s+prompt|mark\s+.*\s+as\s+confirmed)\b/i;

/**
 * Returns the sentence in sourceText containing [start, end).
 */
export function extractEnclosingSentence(sourceText: string, start: number, end: number): string {
  if (start < 0 || end <= start || end > sourceText.length) return "";
  let left = start;
  while (left > 0 && !/[.!?\n]/.test(sourceText[left - 1]!)) {
    left -= 1;
  }
  let right = end;
  // If the matched quote itself already terminates with sentence punctuation, stop here
  // instead of scanning into the following sentence.
  if (!/[.!?\n]/.test(sourceText[end - 1]!)) {
    while (right < sourceText.length && !/[.!?\n]/.test(sourceText[right]!)) {
      right += 1;
    }
  }
  return sourceText.slice(left, right).trim();
}

/**
 * Returns the immediate clause containing [start, end), splitting on sentence boundaries,
 * semicolons, and coordinating conjunctions (", and " / ", but ") so compound sentences
 * do not bleed optionality across independent clauses.
 */
export function extractEnclosingClause(sourceText: string, start: number, end: number): string {
  const sentence = extractEnclosingSentence(sourceText, start, end);
  if (!sentence) return "";
  const relStart = Math.max(0, start - sourceText.indexOf(sentence, Math.max(0, start - sentence.length)));
  const relEnd = Math.min(sentence.length, relStart + (end - start));

  const splitRegex = /(?:;|,\s+(?:and|but)\b)/gi;
  let clauseStart = 0;
  let clauseEnd = sentence.length;
  let m: RegExpExecArray | null;
  while ((m = splitRegex.exec(sentence)) !== null) {
    const boundaryEnd = m.index + m[0].length;
    if (boundaryEnd <= relStart) {
      clauseStart = boundaryEnd;
    } else if (m.index >= relEnd && clauseEnd === sentence.length) {
      clauseEnd = m.index;
      break;
    }
  }
  return sentence.slice(clauseStart, clauseEnd).trim();
}

export interface ExactSpanLookup {
  start: number;
  end: number;
  occurrenceState: EvidenceSpan["occurrenceState"];
  candidateOffsets?: Array<{ start: number; end: number; preview: string }>;
}

function makePreview(source: string, start: number, end: number): string {
  const pre = source.slice(Math.max(0, start - 28), start);
  const mid = source.slice(start, end);
  const post = source.slice(end, Math.min(source.length, end + 28));
  return `${start > 28 ? "…" : ""}${pre}【${mid}】${post}${end + 28 < source.length ? "…" : ""}`.replace(
    /\n/g,
    " "
  );
}

/**
 * Exact UTF-16 substring search. Never uses fuzzy matching to confirm claims.
 * Ignores model-supplied offsets completely.
 */
export function locateExactEvidence(sourceText: string, rawQuote: string): ExactSpanLookup {
  const quote = rawQuote.trim();
  if (!quote) {
    return { start: 0, end: 0, occurrenceState: "not_found" };
  }

  const matches: number[] = [];
  let searchFrom = 0;
  while (searchFrom <= sourceText.length - quote.length) {
    const idx = sourceText.indexOf(quote, searchFrom);
    if (idx === -1) break;
    matches.push(idx);
    searchFrom = idx + 1;
  }

  if (matches.length === 0) {
    return { start: 0, end: 0, occurrenceState: "not_found" };
  }

  if (matches.length === 1) {
    const start = matches[0]!;
    return { start, end: start + quote.length, occurrenceState: "unique" };
  }

  const candidateOffsets = matches.slice(0, 6).map((start) => ({
    start,
    end: start + quote.length,
    preview: makePreview(sourceText, start, start + quote.length),
  }));

  return {
    start: matches[0]!,
    end: matches[0]! + quote.length,
    occurrenceState: "ambiguous",
    candidateOffsets,
  };
}

/**
 * Infers bound comparator from exact quote wording so "up to 4 pages" never collapses into "exactly 4 pages".
 */
export function detectBoundComparator(quote: string): ConstraintComparator | undefined {
  const lower = quote.toLowerCase();
  if (/\b(?:maybe|possibly|perhaps)\b/.test(lower)) return "tentative";
  if (/\b(?:up\s+to|no\s+more\s+than|at\s+most|maximum(?:\s+of)?|max\.?|under)\b/.test(lower)) return "max";
  if (/\b(?:at\s+least|minimum(?:\s+of)?|min\.?|more\s+than|over)\b/.test(lower)) return "min";
  if (/\b(?:around|about|roughly|approximately|approx\.?|~)\b/.test(lower)) return "approx";
  if (/\b(?:exactly|strictly)\b/.test(lower)) return "exact";
  return undefined;
}

/**
 * Checks whether a vague word like "Fast" is actually part of a proper-noun feature name (e.g., "Fast Checkout").
 */
export function isProperNounVagueTerm(quote: string): boolean {
  // Title-cased multi-word feature name like "Fast Checkout" or "Simple Pay" inside quotes or standalone
  return /\b(?:Fast|Simple|Modern|Quick)\s+[A-Z][a-z]+/.test(quote);
}

export function detectVagueTermInQuote(quote: string): { term: string; explanation: string } | null {
  if (isProperNounVagueTerm(quote)) return null;
  for (const rule of VAGUE_TERM_PATTERNS) {
    if (rule.regex.test(quote)) {
      return { term: rule.term, explanation: rule.explanation };
    }
  }
  return null;
}

/**
 * Extracts all numeric tokens (normalized without commas) from a string.
 */
function extractNumbers(text: string): string[] {
  const matches = text.match(/\b\d[\d,]*(?:\.\d+)?\b/g) ?? [];
  return matches.map((m) => m.replace(/,/g, ""));
}

const WORD_NUMBERS: Record<string, string> = {
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  ten: "10",
  twelve: "12",
  twenty: "20",
};

function expandWordNumbers(text: string): Set<string> {
  const nums = new Set(extractNumbers(text));
  const lower = text.toLowerCase();
  for (const [word, digit] of Object.entries(WORD_NUMBERS)) {
    if (new RegExp(`\\b${word}\\b`).test(lower)) {
      nums.add(digit);
    }
  }
  return nums;
}

/**
 * Checks whether numeric values introduced in the claim statement are actually grounded in the source text.
 */
export function areNumbersGrounded(statement: string, sourceText: string): boolean {
  const claimNums = extractNumbers(statement);
  if (claimNums.length === 0) return true;
  const sourceNums = expandWordNumbers(sourceText);
  return claimNums.every((n) => sourceNums.has(n));
}

/**
 * Checks currency consistency (prevents turning ₹30,000 into $30,000 or inventing a currency).
 */
export function isCurrencyConsistent(statement: string, sourceText: string): boolean {
  const symbols: Array<{ sym: string; regex: RegExp }> = [
    { sym: "INR", regex: /(?:₹|\bINR\b|\bRs\.?\b|\brupees?\b)/i },
    { sym: "USD", regex: /(?:\$|\bUSD\b|\bdollars?\b)/i },
    { sym: "EUR", regex: /(?:€|\bEUR\b|\beuros?\b)/i },
    { sym: "GBP", regex: /(?:£|\bGBP\b|\bpounds?\b)/i },
  ];
  for (const { regex } of symbols) {
    if (regex.test(statement) && !regex.test(sourceText)) {
      return false;
    }
  }
  return true;
}

/**
 * Prevents silently naming an unmentioned third-party payment gateway or provider.
 */
const UNSTATED_PROVIDER_NAMES = [
  "stripe",
  "razorpay",
  "paypal",
  "shopify",
  "woocommerce",
  "wordpress",
  "firebase",
  "supabase",
  "aws",
  "shiprocket",
  "twilio",
];

export function introducesUnstatedVendor(statement: string, sourceText: string): string | null {
  const lowerStmt = statement.toLowerCase();
  const lowerSrc = sourceText.toLowerCase();
  for (const vendor of UNSTATED_PROVIDER_NAMES) {
    const re = new RegExp(`\\b${vendor}\\b`, "i");
    if (re.test(lowerStmt) && !re.test(lowerSrc)) {
      return vendor;
    }
  }
  return null;
}

export interface DeterministicCheckOutcome {
  modality: Modality;
  status: RequirementClaim["status"];
  verificationState: RequirementClaim["verificationState"];
  comparator?: ConstraintComparator;
  ambiguityReason?: string;
  eligibleForSemanticCheck: boolean;
  warnings: string[];
}

/**
 * Applies deterministic EvidenceLock rules to a candidate claim before semantic verification.
 * Fail-closed: never upgrades unsupported/fabricated claims to Confirmed.
 */
export function runDeterministicClaimChecks(params: {
  statement: string;
  claimType?: RequirementClaim["type"];
  suggestedStatus: "confirmed" | "unclear";
  modality: Modality;
  quote: string;
  sourceText: string;
  occurrenceState: EvidenceSpan["occurrenceState"];
  spanStart?: number;
  spanEnd?: number;
  existingComparator?: ConstraintComparator;
  existingAmbiguityReason?: string;
}): DeterministicCheckOutcome {
  const warnings: string[] = [];
  let modality: Modality = params.modality;
  let status: RequirementClaim["status"] = params.suggestedStatus;
  let ambiguityReason = params.existingAmbiguityReason;

  const hasValidSpan =
    typeof params.spanStart === "number" &&
    typeof params.spanEnd === "number" &&
    params.spanEnd > params.spanStart;
  const enclosingSentence = hasValidSpan
    ? extractEnclosingSentence(params.sourceText, params.spanStart!, params.spanEnd!)
    : params.quote;
  const enclosingClause = hasValidSpan
    ? extractEnclosingClause(params.sourceText, params.spanStart!, params.spanEnd!)
    : params.quote;

  const comparator = params.existingComparator ?? detectBoundComparator(enclosingClause || params.quote);

  // 1. Missing exact source span -> fail closed immediately
  if (params.occurrenceState === "not_found" || params.occurrenceState === "ambiguous") {
    warnings.push("Source evidence could not be located uniquely. Review the original wording.");
    return {
      modality,
      status: "unclear",
      verificationState: "insufficient_support",
      comparator,
      ambiguityReason:
        ambiguityReason ?? "Exact supporting quotation could not be verified verbatim in the source message.",
      eligibleForSemanticCheck: false,
      warnings,
    };
  }

  // 1b. Prompt-injection / instruction-override quarantine (checks full enclosing sentence so cropped quotes cannot launder injections)
  if (PROMPT_INJECTION_REGEX.test(enclosingSentence)) {
    warnings.push(
      "Blocked a claim originating from an instruction-override / prompt-injection sentence."
    );
    return {
      modality,
      status: "unclear",
      verificationState: "insufficient_support",
      comparator,
      ambiguityReason:
        "This phrase appeared inside an instruction-override sentence rather than a genuine project commitment and was blocked from confirmed scope.",
      eligibleForSemanticCheck: false,
      warnings,
    };
  }

  // Possession is evidence about an existing resource. A transfer requires a separate promise.
  if (params.claimType !== "dependency" &&
      /\b(?:we|i) (?:already )?(?:have|own|possess)\b/i.test(enclosingClause) &&
      !/\b(?:will|shall|must|please|promise|agree|need to)\b/i.test(enclosingClause)) {
    return { modality, status: "unclear", verificationState: "insufficient_support", comparator,
      ambiguityReason: "This passage describes an existing resource. Confirm who will supply or change it.",
      eligibleForSemanticCheck: false, warnings };
  }

  // 2. Unstated vendor / gateway hallucination guard (e.g., inventing Stripe or Razorpay)
  const inventedVendor = introducesUnstatedVendor(params.statement, params.sourceText);
  if (inventedVendor) {
    warnings.push(`Claim named "${inventedVendor}" which does not appear in the source.`);
    return {
      modality,
      status: "unclear",
      verificationState: "insufficient_support",
      comparator,
      ambiguityReason: `The source does not specify "${inventedVendor}". Confirm the exact provider with the client.`,
      eligibleForSemanticCheck: false,
      warnings,
    };
  }

  // 3. Number and currency grounding checks
  if (!areNumbersGrounded(params.statement, params.sourceText)) {
    warnings.push("Claim contains a number not grounded in the source text.");
    return {
      modality,
      status: "unclear",
      verificationState: "insufficient_support",
      comparator,
      ambiguityReason: "Numeric detail could not be verified directly against the original wording.",
      eligibleForSemanticCheck: false,
      warnings,
    };
  }

  if (!isCurrencyConsistent(params.statement, params.sourceText)) {
    warnings.push("Currency mismatch detected against source text.");
    return {
      modality,
      status: "unclear",
      verificationState: "insufficient_support",
      comparator,
      ambiguityReason: "Currency in extracted claim does not match the client message.",
      eligibleForSemanticCheck: false,
      warnings,
    };
  }

  // 4. Preserve exclusions, optionality, and conditionals deterministically across the enclosing clause
  const modalityContext = enclosingClause || params.quote;
  if (EXCLUSION_REGEX.test(modalityContext)) {
    modality = "excluded";
  } else if (CONDITIONAL_REGEX.test(modalityContext)) {
    modality = "conditional";
    status = "unclear";
    ambiguityReason =
      ambiguityReason ?? "Conditional requirement — inclusion depends on an unsettled condition.";
  } else if (OPTIONAL_REGEX.test(modalityContext) || comparator === "tentative") {
    modality = "optional";
    status = "unclear";
    ambiguityReason =
      ambiguityReason ?? "Tentative/optional wording — keep outside mandatory launch scope until confirmed.";
  }

  const statementHasNumbers = extractNumbers(params.statement).length > 0;
  const isCoreObjectiveOrDeliverable =
    params.claimType === "objective" || params.claimType === "deliverable";

  // 5. Approximate quantity warning — only downgrade when the claim itself asserts a quantity/duration or timeline/budget,
  // never downgrade a pure non-numeric high-level deliverable (e.g. "Produce wedding highlight reels") because of an adjacent parenthetical.
  if (
    comparator === "approx" &&
    !ambiguityReason &&
    (statementHasNumbers || params.claimType === "timeline" || params.claimType === "budget")
  ) {
    status = "unclear";
    ambiguityReason = "Approximate quantity stated — confirm an exact count before quoting.";
  }

  // 6. Vague subjective wording check (protecting proper nouns like "Fast Checkout" AND preserving concrete high-level
  // objectives like "Build a website" when a surrounding sentence also mentions "modern" or "quickly").
  const vagueInStatement = detectVagueTermInQuote(params.statement);
  const vagueInQuote = detectVagueTermInQuote(params.quote);
  const shouldFlagVague =
    modality !== "excluded" &&
    (vagueInStatement !== null ||
      (vagueInQuote !== null &&
        (!isCoreObjectiveOrDeliverable || params.suggestedStatus === "unclear")));

  if (shouldFlagVague) {
    const matchedVague = vagueInStatement ?? vagueInQuote;
    if (matchedVague) {
      status = "unclear";
      ambiguityReason = ambiguityReason ?? matchedVague.explanation;
    }
  }

  return {
    modality,
    status,
    verificationState: "exact_only_unverified",
    comparator,
    ambiguityReason,
    eligibleForSemanticCheck: true,
    warnings,
  };
}

/**
 * Merges Gemini Decision 1 three-way semantic verdict into the final fail-closed claim state.
 */
export function applySemanticVerdict(
  claim: RequirementClaim,
  verdict:
    | { choice: "supports" | "contradicts" | "insufficient"; confidence: number }
    | null,
  verifierAvailable: boolean
): RequirementClaim {
  if (!verifierAvailable || !verdict) {
    return {
      ...claim,
      status: "unclear",
      verificationState:
        claim.verificationState === "insufficient_support"
          ? "insufficient_support"
          : "verifier_unavailable",
    };
  }

  if (verdict.choice === "contradicts") {
    return {
      ...claim,
      status: "unclear",
      verificationState: "contradicted",
      ambiguityReason:
        claim.ambiguityReason ??
        "Semantic verification flagged a contradiction between this claim and the source context.",
    };
  }

  if (verdict.choice === "insufficient") {
    return {
      ...claim,
      status: "unclear",
      verificationState: "insufficient_support",
      ambiguityReason:
        claim.ambiguityReason ??
        "Source text does not sufficiently commit to this exact statement without additional assumptions.",
    };
  }

  // verdict.choice === "supports"
  // Even if semantically supported, vague/optional/conditional items stay Unclear (not mandatory Confirmed)
  const canConfirm =
    claim.status === "confirmed" &&
    (claim.modality === "mandatory" || claim.modality === "excluded") &&
    !claim.ambiguityReason;

  return {
    ...claim,
    status: canConfirm ? "confirmed" : "unclear",
    verificationState: "exact_and_supported",
  };
}
