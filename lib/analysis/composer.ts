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

export function composeBrief(revision: ProjectRevision): ComposedBrief {
  const activeCategory = revision.categoryOverride ?? revision.category;
  const categoryLabel = DOMAIN_PROFILES[activeCategory]?.label ?? "Digital Project";

  const confirmed = revision.claims.filter(isConfirmed);
  const userDecisions = revision.claims.filter((c) => c.provenance === "user_decision");

  const explicitExclusions = confirmed.filter((c) => c.modality === "excluded");
  const optionalOrConditional = revision.claims.filter(
    (c) => c.modality === "optional" || c.modality === "conditional"
  );

  const confirmedDeliverables = confirmed.filter(
    (c) =>
      c.modality === "mandatory" &&
      (c.type === "deliverable" || c.type === "objective") &&
      c.actor !== "client" && c.actor !== "third_party"
  );

  const confirmedFunctionality = confirmed.filter(
    (c) => c.modality === "mandatory" && (c.type === "functional" || c.type === "non_functional")
  );

  const confirmedConstraints = confirmed.filter(
    (c) => c.modality === "mandatory" && (c.type === "constraint" || c.type === "dependency")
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
    (c) => c.modality === "mandatory" && c.type === "responsibility" && (c.actor === "client" || c.actor === "shared")
  );

  const acceptanceCriteria = confirmed.filter((c) => c.type === "acceptance" && c.modality === "mandatory");
  const openIssues = revision.issues.filter((i) => i.state === "open");
  const resolvedIssues = revision.issues.filter((i) => i.state === "resolved");

  return {
    title: revision.projectTitle,
    categoryLabel,
    overview: revision.summaryEdited ? revision.projectSummary : confirmed.filter(c => c.modality === "mandatory" && ["objective", "deliverable"].includes(c.type)).slice(0, 3).map(c => c.statement).join(". "),
    confirmedDeliverables,
    confirmedFunctionality,
    confirmedConstraints,
    explicitExclusions,
    timelineText,
    budgetText,
    builderResponsibilities,
    clientResponsibilities,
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
  lines.push(`**Revision:** ${markdownText(revision.revisionId)}`);
  lines.push("");

  lines.push("## Overview");
  lines.push(markdownText(b.overview) || "To be confirmed");
  lines.push("");

  lines.push("## Deliverables Checklist (Confirmed Mandatory Scope Only)");
  const checklistItems = [...b.confirmedDeliverables, ...b.confirmedFunctionality];
  if (checklistItems.length === 0) {
    lines.push("- No confirmed mandatory deliverables yet — review open questions first.");
  } else {
    for (const item of checklistItems) {
      const done = Boolean(revision.checklistDoneMap[item.id]);
      lines.push(
        `- [${done ? "x" : " "}] ${markdownText(item.statement)}${formatConstraintNote(item)}${provenanceTag(item)}`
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
  if (b.builderResponsibilities.length === 0) {
    lines.push("- To be confirmed");
  } else {
    for (const r of b.builderResponsibilities) {
      lines.push(`- ${markdownText(r.statement)}${provenanceTag(r)}`);
    }
  }
  lines.push("### Client");
  if (b.clientResponsibilities.length === 0) {
    lines.push("- To be confirmed (e.g., copy, media, approvals)");
  } else {
    for (const r of b.clientResponsibilities) {
      lines.push(`- ${markdownText(r.statement)}${provenanceTag(r)}`);
    }
  }
  lines.push("");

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
    b.openIssues.slice(0, 7).forEach((issue, idx) => {
      lines.push(`${idx + 1}. ${markdownText(issue.question)}`);
    });
    lines.push("");
  }

  if (revision.freeformNotes.trim()) {
    lines.push("## Additional Notes (User-Authored)");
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
      : open.slice(0, 5);

  if (chosen.length === 0) {
    return `Hi! Everything looks clear for "${projectTitle}". I'll share the final estimate and next steps shortly.`;
  }

  const lines = [
    `Hi! Thanks for sharing the details for ${projectTitle}. Before I finalize the estimate and timeline, could you help clarify ${chosen.length === 1 ? "one quick point" : `these ${chosen.length} quick points`}?`,
    "",
    ...chosen.map((issue, idx) => `${idx + 1}. ${issue.question}`),
    "",
    "Once you confirm these, I'll lock in the exact scope, deliverables checklist, and quote. Thanks!",
  ];

  return lines.join("\n");
}
