import { DOMAIN_PROFILES } from "@/lib/profiles";
import type { ProjectRevision, RequirementClaim, ScopeIssue } from "@/lib/schemas/briefready";

export interface ComposedBrief {
  title: string;
  categoryLabel: string;
  overview: string;
  confirmedDeliverables: RequirementClaim[];
  confirmedFunctionality: RequirementClaim[];
  confirmedConstraints: RequirementClaim[];
  explicitExclusions: RequirementClaim[];
  timelineText: string;
  budgetText: string;
  builderResponsibilities: RequirementClaim[];
  clientResponsibilities: RequirementClaim[];
  thirdPartyResponsibilities: RequirementClaim[];
  acceptanceCriteria: RequirementClaim[];
  optionalOrConditional: RequirementClaim[];
  userDecisions: RequirementClaim[];
  openIssues: ScopeIssue[];
  resolvedIssues: ScopeIssue[];
}

function provenanceTag(claim: RequirementClaim): string {
  if (claim.provenance === "client_clarification") return " (client clarification)";
  if (claim.provenance === "user_decision") return " (proposed by you — awaiting client confirmation)";
  return "";
}

function formatConstraintNote(claim: RequirementClaim): string {
  const c = claim.constraints;
  if (!c?.comparator || c.comparator === "exact") return "";
  const map: Record<string, string> = {
    min: "at least",
    max: "up to",
    approx: "approximately",
    tentative: "tentative",
  };
  const label = map[c.comparator];
  return label ? ` [${label}]` : "";
}

/**
 * Pure deterministic composition from the canonical active ProjectRevision.
 * Never makes an unrestricted LLM rewrite call.
 */
export function isConfirmed(c: RequirementClaim): boolean {
  return c.status === "confirmed" && c.provenance !== "user_decision" && c.contradictionIds.length === 0 &&
    (c.verificationState === "exact_and_supported" || c.verificationState === "manually_attested");
}

export function suggestedTitle(revision: ProjectRevision) {
  const subject = revision.claims.find(claim => isConfirmed(claim) && claim.modality === "mandatory" &&
    (claim.type === "deliverable" || claim.type === "objective") &&
    claim.actor !== "client" && claim.actor !== "third_party" && claim.statement.length <= 90);
  const fallback = DOMAIN_PROFILES[revision.categoryOverride ?? revision.category].label;
  if (!subject) return fallback + " brief";
  const title = subject.statement.replace(/^(?:please )?(?:build|create|design|deliver|develop|produce) (?:an? |the )?/i, "").replace(/[.!]+$/, "");
  return title.charAt(0).toUpperCase() + title.slice(1);
}

export function composeBrief(revision: ProjectRevision): ComposedBrief {
  const activeCategory = revision.categoryOverride ?? revision.category;
  const categoryLabel = DOMAIN_PROFILES[activeCategory]?.label ?? "Digital Project";

  const confirmed = revision.claims.filter(isConfirmed);
  const userDecisions = revision.claims.filter((c) => c.provenance === "user_decision");

  const explicitExclusions = confirmed.filter((c) => c.modality === "excluded");
  const optionalOrConditional = revision.claims.filter(
    (c) => (c.modality === "optional" || c.modality === "conditional") &&
      c.provenance !== "user_decision" && !c.contradictionIds.length &&
      ["exact_and_supported", "manually_attested"].includes(c.verificationState)
  );

  const objectives = confirmed.filter(c => c.type === "objective" && c.modality === "mandatory" &&
    c.actor !== "client" && c.actor !== "third_party");
  const confirmedDeliverables = confirmed.filter(
    (c) =>
      c.modality === "mandatory" &&
      c.type === "deliverable" &&
      c.actor !== "client" && c.actor !== "third_party"
  );

  const confirmedFunctionality = confirmed.filter(
    (c) => c.modality === "mandatory" && c.actor !== "client" && c.actor !== "third_party" && (c.type === "functional" || c.type === "non_functional")
  );

  const confirmedConstraints = confirmed.filter(
    (c) => c.modality === "mandatory" && (c.type === "constraint" || (c.type === "dependency" && !["client","third_party","shared"].includes(c.actor)))
  );

  const timelineClaims = confirmed.filter((c) => c.type === "timeline" && c.modality === "mandatory");
  const budgetClaims = confirmed.filter((c) => c.type === "budget" && c.modality === "mandatory");

  const timelineText =
    timelineClaims.length > 0
      ? timelineClaims.map((c) => `${c.statement}${provenanceTag(c)}`).join("; ")
      : "To be confirmed";

  const budgetText =
    budgetClaims.length > 0
      ? budgetClaims.map((c) => `${c.statement}${provenanceTag(c)}`).join("; ")
      : "To be confirmed";

  const builderResponsibilities = confirmed.filter(
    (c) =>
      c.modality === "mandatory" &&
      (c.actor === "builder" || c.actor === "shared") &&
      (c.type === "deliverable" || c.type === "functional" || c.type === "responsibility")
  );

  const clientResponsibilities = confirmed.filter(
    (c) => c.modality === "mandatory" && (c.actor === "client" || c.actor === "shared") &&
      ["dependency", "responsibility", "deliverable", "objective", "functional", "non_functional"].includes(c.type)
  );
  const thirdPartyResponsibilities = confirmed.filter(
    c => c.modality === "mandatory" && c.actor === "third_party"
  );

  const acceptanceCriteria = confirmed.filter((c) => c.type === "acceptance" && c.modality === "mandatory");
  const openIssues = revision.issues.filter((i) => i.state === "open");
  const resolvedIssues = revision.issues.filter((i) => i.state === "resolved");

  return {
    title: revision.projectTitle.trim() || suggestedTitle(revision),
    categoryLabel,
    overview: revision.summaryEdited ? revision.projectSummary : (objectives.length ? objectives : confirmedDeliverables.slice(0, 1)).map(c => c.statement).join(". "),
    confirmedDeliverables,
    confirmedFunctionality,
    confirmedConstraints,
    explicitExclusions,
    timelineText,
    budgetText,
    builderResponsibilities,
    clientResponsibilities,
    thirdPartyResponsibilities,
    acceptanceCriteria,
    optionalOrConditional,
    userDecisions,
    openIssues,
    resolvedIssues,
  };
}

/**
 * Generates clean, copy-ready Markdown reflecting the exact reviewed revision.
 */
function markdownText(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/([\\`*_{}\[\]#!|])/g, "\\$1").replace(/[\r\n]+/g, " ");
}

export function exportBriefToMarkdown(revision: ProjectRevision): string {
  const b = composeBrief(revision);
  const lines: string[] = [];

  lines.push(`# ${markdownText(b.title)}`);
  lines.push(`**Category:** ${b.categoryLabel}  `);
  lines.push("");

  lines.push("## Overview");
  lines.push(markdownText(b.overview) || "To be confirmed");
  lines.push("");

  lines.push("## Deliverables");
  const checklistItems = [...b.confirmedDeliverables, ...b.confirmedFunctionality];
  if (checklistItems.length === 0) {
    lines.push("- To be confirmed");
  } else {
    for (const item of checklistItems) {
      const owner = item.actor === "shared" ? "shared" : item.actor === "builder" ? "freelancer" : "owner to be confirmed";
      const done = Boolean(revision.checklistDoneMap[item.id]);
      lines.push(
        `- [${done ? "x" : " "}] ${markdownText(item.statement)}${formatConstraintNote(item)}${provenanceTag(item)} (${owner})`
      );
    }
  }
  lines.push("");

  lines.push("## Timeline & Budget");
  lines.push(`- **Timeline:** ${markdownText(b.timelineText)}`);
  lines.push(`- **Budget:** ${markdownText(b.budgetText)}`);
  lines.push("");

  lines.push("## Responsibilities");
  lines.push("### Builder / Team");
  const additionalTasks = b.builderResponsibilities.filter(task => !checklistItems.includes(task));
  if (additionalTasks.length === 0) {
    lines.push(b.builderResponsibilities.length ? "- See assigned deliverables above." : "- To be confirmed");
  } else {
    for (const r of additionalTasks) {
      lines.push(`- ${markdownText(r.statement)}${provenanceTag(r)}`);
    }
  }
  lines.push("### Client tasks and resources");
  if (b.clientResponsibilities.length === 0) {
    lines.push("- To be confirmed");
  } else {
    for (const r of b.clientResponsibilities) {
      lines.push(`- ${markdownText(r.statement)}${provenanceTag(r)}`);
    }
  }
  lines.push("");

  if (b.thirdPartyResponsibilities.length) {
    lines.push("### Third parties");
    for (const item of b.thirdPartyResponsibilities) lines.push(`- ${markdownText(item.statement)}`);
    lines.push("");
  }

  if (b.confirmedConstraints.length > 0) {
    lines.push("## Explicit Constraints & Dependencies");
    for (const c of b.confirmedConstraints) {
      lines.push(`- ${markdownText(c.statement)}${formatConstraintNote(c)}${provenanceTag(c)}`);
    }
    lines.push("");
  }

  if (b.explicitExclusions.length > 0) {
    lines.push("## Explicit Out-of-Scope / Launch Exclusions");
    for (const e of b.explicitExclusions) {
      lines.push(`- ${markdownText(e.statement)}${provenanceTag(e)}`);
    }
    lines.push("");
  }

  if (b.optionalOrConditional.length > 0) {
    lines.push("## Optional / Conditional Ideas (Outside Committed Scope)");
    for (const opt of b.optionalOrConditional) {
      const label = opt.modality === "conditional" ? "Conditional" : "Optional";
      lines.push(`- **${label}:** ${markdownText(opt.statement)}${provenanceTag(opt)}`);
    }
    lines.push("");
  }

  if (b.userDecisions.length > 0) {
    lines.push("## Proposed by Builder (Awaiting Client Confirmation)");
    for (const u of b.userDecisions) {
      lines.push(`- ${markdownText(u.statement)}`);
    }
    lines.push("");
  }

  lines.push("## Acceptance Criteria");
  if (b.acceptanceCriteria.length === 0) {
    lines.push("- To be confirmed");
  } else {
    for (const a of b.acceptanceCriteria) {
      lines.push(`- ${markdownText(a.statement)}${provenanceTag(a)}`);
    }
  }
  lines.push("");

  if (b.openIssues.length > 0) {
    lines.push("## Prioritised Questions for the Client");
    b.openIssues.forEach((issue, idx) => {
      lines.push(`${idx + 1}. ${markdownText(issue.question)}`);
    });
    lines.push("");
  }

  if (revision.freeformNotes.trim()) {
    lines.push("## Additional notes");
    lines.push(markdownText(revision.freeformNotes.trim()));
    lines.push("");
  }

  return lines.join("\n").trim() + "\n";
}

/**
 * Generates a polite, plain-language WhatsApp / email message containing selected or top questions.
 */
export function buildClientQuestionsMessage(
  projectTitle: string,
  issues: ScopeIssue[],
  selectedIds?: Set<string>
): string {
  const open = issues.filter((i) => i.state === "open");
  const chosen =
    selectedIds && selectedIds.size > 0
      ? open.filter((i) => selectedIds.has(i.id))
      : open.slice(0, 3);

  if (chosen.length === 0) {
    return `Hi! Please confirm that the brief for "${projectTitle}" reflects the work you need.`;
  }

  const lines = [
    `Hi! Thanks for sharing the details for ${projectTitle}. Before I finalize the estimate and timeline, could you help clarify ${chosen.length === 1 ? "one quick point" : `these ${chosen.length} quick points`}?`,
    "",
    ...chosen.map((issue, idx) => `${idx + 1}. ${issue.question}`),
    "",
    "Thanks! This will help me prepare an accurate estimate.",
  ];

  return lines.join("\n");
}
