import type { ProjectCategory } from "@/lib/schemas/briefready";

export interface ProfileGapRule {
  category: string;
  title: string;
  rationale: string;
  question: string;
  suggestedOptions: string[];
  blocksEstimate: boolean;
  impactsScope: boolean;
  impactsScheduleOrBudget: boolean;
  impactsAcceptance: boolean;
  /** Regexes indicating the request already addresses this decision. */
  satisfiedBy: RegExp[];
  /** Regexes indicating this decision is irrelevant for this specific request (negative suppression). */
  suppressedBy?: RegExp[];
}

export interface DomainProfile {
  id: ProjectCategory;
  label: string;
  gaps: ProfileGapRule[];
}

const COMMON_DEADLINE_GAP: ProfileGapRule = {
  category: "timeline",
  title: "Target delivery date",
  rationale: "Without a concrete deadline or milestone date, schedule commitments cannot be estimated safely.",
  question: "What exact calendar date or timeframe do you need this delivered by?",
  suggestedOptions: ["Within 2 weeks", "Within 1 month", "Flexible — open to recommendation"],
  blocksEstimate: true,
  impactsScope: false,
  impactsScheduleOrBudget: true,
  impactsAcceptance: false,
  satisfiedBy: [
    /\b(?:\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+\d{4})?|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:,?\s+\d{4})?|\d{4}-\d{2}-\d{2}|\d+\s+(?:days?|weeks?|months?)|by\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|end\s+of\s+month|next\s+week))\b/i,
  ],
};

const COMMON_BUDGET_GAP: ProfileGapRule = {
  category: "budget",
  title: "Budget range or ceiling",
  rationale: "An unspecified budget creates mismatch between scope depth and expected investment.",
  question: "What budget range have you allocated for this project?",
  suggestedOptions: ["Fixed budget (I'll enter it)", "Flexible range (I'll enter it)", "Not decided yet"],
  blocksEstimate: true,
  impactsScope: false,
  impactsScheduleOrBudget: true,
  impactsAcceptance: false,
  satisfiedBy: [/(?:₹|\$|€|£|inr|usd|eur|rs\.?)\s*\d[\d,]*(?:\.\d+)?(?:\s*[kKlL])?|\d[\d,]*(?:\s*[kKlL])?\s*(?:rupees|dollars|inr|usd|budget)/i],
};

const COMMON_ACCEPTANCE_GAP: ProfileGapRule = {
  category: "acceptance_criteria",
  title: "Definition of done & approval criteria",
  rationale: "Agreeing on what counts as finished prevents late-stage disputes and endless revisions.",
  question: "What criteria will determine that the project is complete and ready for final sign-off?",
  suggestedOptions: [
    "Matches agreed screens & passes browser/device testing",
    "Live deployment + final owner walkthrough",
    "Source files delivered with up to 2 revision rounds",
  ],
  blocksEstimate: false,
  impactsScope: false,
  impactsScheduleOrBudget: false,
  impactsAcceptance: true,
  satisfiedBy: [/\b(?:acceptance\s+criteria|definition\s+of\s+done|sign[- ]?off|approved\s+when|complete\s+when)\b/i],
};

export const DOMAIN_PROFILES: Record<ProjectCategory, DomainProfile> = {
  website: {
    id: "website",
    label: "Website Development",
    gaps: [
      {
        category: "page_scope",
        title: "Exact pages & sections required",
        rationale: "Knowing which specific pages must be built directly sizes design and development effort.",
        question: "Which specific pages need to be included at launch (e.g., Home, About, Services, Contact)?",
        suggestedOptions: ["Home, About, Services, Contact", "Single landing page", "Home, Menu/Portfolio, About, Contact"],
        blocksEstimate: true,
        impactsScope: true,
        impactsScheduleOrBudget: true,
        impactsAcceptance: false,
        satisfiedBy: [
          /\bhome\s*,\s*[a-z][a-z\s/&'-]+,\s*[a-z]/i,
          /\b(?:home\s*,?\s*(?:about|menu|services|contact|portfolio|gallery|pricing)|pages?\s*(?:are|:|-|—)\s*[a-z]+,\s*[a-z]+)\b/i,
        ],
      },
      {
        category: "content_ownership",
        title: "Written copy & media ownership",
        rationale: "Waiting on text or brand assets from the client is a top cause of project delays.",
        question: "Who will provide the written page copy, brand logo, and any remaining images?",
        suggestedOptions: ["Client provides all text and images", "Client provides photos; developer writes draft copy", "Need help with both copy and visuals"],
        blocksEstimate: false,
        impactsScope: true,
        impactsScheduleOrBudget: true,
        impactsAcceptance: false,
        satisfiedBy: [/\b(?:(?:we|i|client)\s+(?:will\s+)?(?:provide|supply|send)\s+(?:all\s+)?(?:copy|text|content)\s+and\s+(?:photos|images)|all\s+content\s+is\s+ready)\b/i],
      },
      {
        category: "hosting_domain",
        title: "Domain & hosting responsibility",
        rationale: "Clarifies whether setup and recurring hosting fees belong to the client or builder.",
        question: "Do you already have a domain and hosting provider, or should deployment setup be included?",
        suggestedOptions: ["Client already has domain & hosting", "Need domain + free/low-cost hosting setup", "Decide after design"],
        blocksEstimate: false,
        impactsScope: true,
        impactsScheduleOrBudget: false,
        impactsAcceptance: false,
        satisfiedBy: [/\b(?:vercel|netlify|aws|hostinger|godaddy|cloudflare|hosting\s+(?:is|will\s+be)\s+(?:included|handled|provided)|own\s+hosting)\b/i],
      },
      COMMON_DEADLINE_GAP,
      COMMON_BUDGET_GAP,
      COMMON_ACCEPTANCE_GAP,
    ],
  },
  ecommerce: {
    id: "ecommerce",
    label: "E-Commerce Development",
    gaps: [
      {
        category: "catalogue_scope",
        title: "Launch product catalogue size",
        rationale: "Effort varies significantly between 10 simple items and 500+ variants with size/color matrices.",
        question: "How many products (and variants like size or color) need to be listed at launch?",
        suggestedOptions: ["Under 25 products", "25 – 100 products", "100+ products with variants", "Client will upload products via admin"],
        blocksEstimate: true,
        impactsScope: true,
        impactsScheduleOrBudget: true,
        impactsAcceptance: false,
        satisfiedBy: [/\b\d+\s+(?:products?|skus?|items?|catalog)\b/i],
      },
      {
        category: "payment_provider",
        title: "Payment gateway choice",
        rationale: "Confirming online payments does not specify which provider (e.g., Razorpay, Stripe, UPI) or checkout flow is needed.",
        question: "Which payment provider or payment methods do you want to support at checkout?",
        suggestedOptions: ["Razorpay (UPI / Cards / NetBanking)", "Stripe", "Cash on delivery + UPI", "Need a recommendation"],
        blocksEstimate: false,
        impactsScope: true,
        impactsScheduleOrBudget: false,
        impactsAcceptance: false,
        satisfiedBy: [/\b(?:razorpay|stripe|paypal|cashfree|phonepe|payu|square|shopify\s+payments)\b/i],
        suppressedBy: [/\b(?:no\s+online\s+(?:orders?|payments?|checkout)|without\s+payments?)\b/i],
      },
      {
        category: "shipping_fulfilment",
        title: "Shipping & order fulfilment rules",
        rationale: "Physical goods require shipping zones, rates, or courier integration; digital goods do not.",
        question: "How will orders be shipped or fulfilled (flat rate, courier API, or local pickup)?",
        suggestedOptions: ["Flat shipping rate", "Courier integration (e.g., Shiprocket)", "Local delivery / pickup only"],
        blocksEstimate: false,
        impactsScope: true,
        impactsScheduleOrBudget: true,
        impactsAcceptance: false,
        satisfiedBy: [/\b(?:shiprocket|delhivery|flat\s+rate\s+shipping|local\s+pickup|courier|fulfilment|shipping\s+zones?)\b/i],
        suppressedBy: [/\b(?:digital[- ]only|ebooks?|pdf\s+downloads?|downloadable|virtual\s+products?|no\s+physical\s+shipping|no\s+online\s+orders?)\b/i],
      },
      {
        category: "hosting_domain",
        title: "Hosting, domain & store administration",
        rationale: "Clarifies who owns hosting, domain setup, and ongoing product/order management.",
        question: "Who will handle domain, hosting, and day-to-day product updates after launch?",
        suggestedOptions: ["Client owns accounts; developer deploys", "Developer manages initial setup & handoff", "Not decided yet"],
        blocksEstimate: false,
        impactsScope: true,
        impactsScheduleOrBudget: false,
        impactsAcceptance: false,
        satisfiedBy: [/\b(?:shopify|woocommerce|vercel|aws|hosting\s+(?:handled|provided|included))\b/i],
      },
      COMMON_DEADLINE_GAP,
      COMMON_BUDGET_GAP,
      COMMON_ACCEPTANCE_GAP,
    ],
  },
  mobile: {
    id: "mobile",
    label: "Mobile Application",
    gaps: [
      {
        category: "target_platforms",
        title: "Target mobile platforms",
        rationale: "Building for Android only versus both Android and iOS significantly affects effort and store release.",
        question: "Which mobile platforms do you need for the first release?",
        suggestedOptions: ["Android only", "iOS only", "Both Android and iOS", "Not sure yet"],
        blocksEstimate: true,
        impactsScope: true,
        impactsScheduleOrBudget: true,
        impactsAcceptance: false,
        satisfiedBy: [/\b(?:android\s+and\s+ios|ios\s+and\s+android|android\s+only|ios\s+only|play\s+store\s+and\s+app\s+store)\b/i],
      },
      {
        category: "distribution",
        title: "App store release & developer accounts",
        rationale: "Play Store and Apple App Store publishing require owner developer accounts and review time.",
        question: "Will the app be published to the Play Store / App Store under your own developer accounts?",
        suggestedOptions: ["Client owns store accounts", "Internal / APK distribution only", "Need help setting up store accounts"],
        blocksEstimate: false,
        impactsScope: true,
        impactsScheduleOrBudget: true,
        impactsAcceptance: true,
        satisfiedBy: [/\b(?:play\s+store|app\s+store|testflight|internal\s+apk|enterprise\s+distribution)\b/i],
      },
      COMMON_DEADLINE_GAP,
      COMMON_BUDGET_GAP,
      COMMON_ACCEPTANCE_GAP,
    ],
  },
  design: {
    id: "design",
    label: "UI/UX & Brand Design",
    gaps: [
      {
        category: "deliverable_formats",
        title: "Deliverable file formats & count",
        rationale: "Clarifies exact screen count or logo variations and required source formats (Figma, SVG, PNG).",
        question: "How many screens or design concepts do you need, and which file formats should be delivered?",
        suggestedOptions: ["Figma editable file + SVG/PNG exports", "3 logo concepts + vector brand kit", "Specific screen count (I'll enter it)"],
        blocksEstimate: true,
        impactsScope: true,
        impactsScheduleOrBudget: true,
        impactsAcceptance: true,
        satisfiedBy: [/\b(?:figma|svg|ai|psd|pdf|eps)\b.*\b(?:\d+\s+(?:screens?|concepts?|variations?|pages?))\b|\b(?:\d+\s+(?:screens?|concepts?|variations?))\b.*\b(?:figma|svg|png|pdf)\b/i],
      },
      {
        category: "revisions",
        title: "Included revision rounds",
        rationale: "Defining revision limits upfront prevents unlimited unpaid design iterations.",
        question: "How many rounds of revisions should be included before final sign-off?",
        suggestedOptions: ["2 revision rounds", "3 revision rounds", "Open to standard recommendation"],
        blocksEstimate: false,
        impactsScope: true,
        impactsScheduleOrBudget: true,
        impactsAcceptance: true,
        satisfiedBy: [/\b\d+\s+(?:revision\s+rounds?|revisions?|iterations?)\b/i],
      },
      COMMON_DEADLINE_GAP,
      COMMON_BUDGET_GAP,
      COMMON_ACCEPTANCE_GAP,
    ],
  },
  general_software: {
    id: "general_software",
    label: "Software Development",
    gaps: [
      {
        category: "core_workflows",
        title: "Input/output workflows & user roles",
        rationale: "Clarifying exact inputs, outputs, and user roles keeps scope concrete.",
        question: "What are the exact inputs, expected outputs, and user roles this software must support?",
        suggestedOptions: ["Single admin / internal tool", "Multiple user roles with login", "Automated script / CLI / API"],
        blocksEstimate: true,
        impactsScope: true,
        impactsScheduleOrBudget: true,
        impactsAcceptance: false,
        satisfiedBy: [/\b(?:input\s+is|outputs?\s+(?:a|an|as)|user\s+roles?\s*:)\b/i],
      },
      COMMON_DEADLINE_GAP,
      COMMON_BUDGET_GAP,
      COMMON_ACCEPTANCE_GAP,
    ],
  },
  other: {
    id: "other",
    label: "Creative / General Project",
    gaps: [
      {
        category: "deliverables",
        title: "Concrete final deliverables",
        rationale: "Defining what files or outcomes are handed over ensures both sides share expectations.",
        question: "What exact final deliverables or formats should be handed over when this project is finished?",
        suggestedOptions: ["Final edited files / assets", "Working live link", "Documented report / package"],
        blocksEstimate: true,
        impactsScope: true,
        impactsScheduleOrBudget: true,
        impactsAcceptance: true,
        satisfiedBy: [/\b(?:deliverables?\s*(?:are|include|:))\b/i],
      },
      COMMON_DEADLINE_GAP,
      COMMON_BUDGET_GAP,
      COMMON_ACCEPTANCE_GAP,
    ],
  },
};

/**
 * Lightweight heuristic category classifier (used as fallback & sanity check alongside LLM).
 */
export function inferCategoryHeuristically(text: string): ProjectCategory {
  const lower = text.toLowerCase();
  const isNonSoftwareCreative =
    /\b(?:video\s+edit(?:ing)?|highlight\s+reels?|wedding\s+photo|photography|videography|copywriting|podcast|voiceover|event\s+planning|catering|interior\s+renovation)\b/.test(
      lower
    ) && !/\b(?:website|web\s+app|online\s+store|mobile\s+app)\b/.test(lower);
  if (isNonSoftwareCreative) return "other";

  const isDesignOnly =
    /\b(?:logo|brand\s+identity|brand\s+kit|business\s+card|poster|flyer|brochure|figma\s+designs?\s+only|ui\/ux\s+design\s+only)\b/.test(
      lower
    ) && !/\b(?:website|web\s+app|online\s+store|mobile\s+app|develop|build\s+an?\s+app)\b/.test(lower);
  if (isDesignOnly) return "design";

  if (
    /\b(?:e-?commerce|online\s+store|shopping\s+(?:site|website)|checkout|cart|catalog(?:ue)?|clothing\s+store|sell\s+products?)\b/.test(
      lower
    )
  ) {
    return "ecommerce";
  }

  if (/\b(?:mobile\s+app|android\s+app|ios\s+app|play\s+store|app\s+store|flutter|react\s+native)\b/.test(lower)) {
    return "mobile";
  }

  if (/\b(?:website|landing\s+page|portfolio\s+site|bakery\s+website|web\s+page|four-page|4-page)\b/.test(lower)) {
    return "website";
  }

  if (/\b(?:dashboard|api|script|automation|crm|saas|software|csv|database|portal|cli)\b/.test(lower)) {
    return "general_software";
  }

  return "other";
}
