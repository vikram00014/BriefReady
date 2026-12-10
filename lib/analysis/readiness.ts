import type { ProjectRevision } from "@/lib/schemas/briefready";

export interface ReadinessCategoryStatus {
  id: string;
  label: string;
  weight: number;
  resolved: boolean;
  reason: string;
}

export interface ReadinessSummary {
  scorePercent: number;
  resolvedCount: number;
  totalApplicable: number;
  statusLabel: "Ready for estimate" | "Clarification required" | "Blocked by conflict" | "Insufficient information";
  confirmedCount: number;
  unclearCount: number;
  missingCount: number;
  contradictionCount: number;
  criticalBlockers: string[];
  categories: ReadinessCategoryStatus[];
}

const CATEGORY_DEFS: Array<{
  id: string;
  label: string;
  weight: number;
  claimTypes: string[];
  issueKeys: string[];
}> = [
  {
    id: "objective",
    label: "Project objective",
    weight: 15,
    claimTypes: ["objective"],
    issueKeys: ["objective"],
  },
  {
    id: "deliverables",
    label: "Deliverables & scope",
    weight: 20,
    claimTypes: ["deliverable"],
    issueKeys: ["page_scope", "catalogue_scope", "deliverable_formats", "deliverables", "target_platforms"],
  },
  {
    id: "functionality",
    label: "Core functionality",
    weight: 20,
    claimTypes: ["functional", "non_functional"],
    issueKeys: ["core_workflows", "payment_provider", "shipping_fulfilment"],
  },
  {
    id: "timeline",
    label: "Timeline & deadline",
    weight: 15,
    claimTypes: ["timeline"],
    issueKeys: ["timeline"],
  },
  {
    id: "budget",
    label: "Budget boundaries",
    weight: 10,
    claimTypes: ["budget"],
    issueKeys: ["budget"],
  },
  {
    id: "responsibilities",
    label: "Responsibilities & assets",
    weight: 10,
    claimTypes: ["responsibility", "dependency"],
    issueKeys: ["content_ownership", "hosting_domain", "distribution"],
  },
  {
    id: "acceptance",
    label: "Acceptance criteria",
    weight: 10,
    claimTypes: ["acceptance"],
    issueKeys: ["acceptance_criteria", "revisions"],
  },
];

/**
 * Computes transparent, deterministic Scope Readiness from applicable resolved categories.
 * Never derives readiness from subjective LLM confidence, and never hides critical blockers.
 */
export function computeReadiness(revision: ProjectRevision): ReadinessSummary {
  const confirmedCount = revision.claims.filter((c) => c.status === "confirmed").length;
  const unclearCount = revision.claims.filter((c) => c.status === "unclear").length;
  const openIssues = revision.issues.filter((i) => i.state === "open");
  const missingCount = openIssues.filter((i) => i.kind === "missing_decision").length;
  const contradictions = openIssues.filter((i) => i.kind === "contradiction");
  const contradictionCount = contradictions.length;

  const criticalBlockers: string[] = [];
  for (const conflict of contradictions) {
    criticalBlockers.push(`Conflict: ${conflict.rationale}`);
  }
  for (const issue of openIssues) {
    if (issue.kind !== "contradiction" && issue.scoreReasons.includes("Blocks estimate")) {
      criticalBlockers.push(`${issue.title}`);
    }
  }
  for (const alert of revision.scopeAlerts) {
    if (alert.severity === "major_expansion" || alert.severity === "conflict") {
      criticalBlockers.push(`Scope Guardian: ${alert.summary}`);
    }
  }

  if (revision.claims.length === 0 && openIssues.length === 0) {
    return {
      scorePercent: 0,
      resolvedCount: 0,
      totalApplicable: 0,
      statusLabel: "Insufficient information",
      confirmedCount: 0,
      unclearCount: 0,
      missingCount: 0,
      contradictionCount: 0,
      criticalBlockers: [],
      categories: [],
    };
  }

  const categories: ReadinessCategoryStatus[] = CATEGORY_DEFS.map((def) => {
    const hasOpenIssue = openIssues.some(
      (i) =>
        def.issueKeys.includes(i.category) ||
        (i.kind === "ambiguity" &&
          i.participatingClaimIds.some((cid) => {
            const cl = revision.claims.find((c) => c.id === cid);
            return cl ? def.claimTypes.includes(cl.type) : false;
          }))
    );

    const hasConfirmedClaim = revision.claims.some(
      (c) => c.status === "confirmed" && def.claimTypes.includes(c.type)
    );

    const hasResolvedIssue = revision.issues.some(
      (i) => i.state === "resolved" && def.issueKeys.includes(i.category)
    );

    // Objective can also be satisfied if a clear projectSummary & at least one confirmed deliverable exist
    const objectiveSatisfied =
      def.id === "objective" &&
      (hasConfirmedClaim || (revision.projectSummary.trim().length > 10 && confirmedCount > 0));

    const resolved = !hasOpenIssue && (hasConfirmedClaim || hasResolvedIssue || objectiveSatisfied);

    let reason = "Confirmed";
    if (hasOpenIssue) {
      reason = "Needs client clarification";
    } else if (!resolved) {
      reason = "Not yet specified";
    }

    return {
      id: def.id,
      label: def.label,
      weight: def.weight,
      resolved,
      reason,
    };
  });

  const totalWeight = categories.reduce((sum, c) => sum + c.weight, 0);
  const resolvedWeight = categories.reduce((sum, c) => sum + (c.resolved ? c.weight : 0), 0);
  const scorePercent = totalWeight > 0 ? Math.round((resolvedWeight / totalWeight) * 100) : 0;
  const resolvedCount = categories.filter((c) => c.resolved).length;

  let statusLabel: ReadinessSummary["statusLabel"] = "Clarification required";
  if (contradictionCount > 0) {
    statusLabel = "Blocked by conflict";
  } else if (criticalBlockers.length === 0 && resolvedCount === categories.length) {
    statusLabel = "Ready for estimate";
  }

  return {
    scorePercent,
    resolvedCount,
    totalApplicable: categories.length,
    statusLabel,
    confirmedCount,
    unclearCount,
    missingCount,
    contradictionCount,
    criticalBlockers: criticalBlockers.slice(0, 5),
    categories,
  };
}
