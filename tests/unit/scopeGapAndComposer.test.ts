import { describe, expect, it } from "vitest";
import { composeBrief, exportBriefToMarkdown } from "@/lib/analysis/composer";
import { computeReadiness } from "@/lib/analysis/readiness";
import { buildPrioritizedIssues } from "@/lib/analysis/scopeGap";
import {
  applyManualClarificationToRevision,
  createManualRevision,
  editClaimInRevision,
  pushRevision,
  undoRevision,
  INITIAL_HISTORY_STATE,
} from "@/lib/state/revisionReducer";
import { SCHEMA_VERSION, type ProjectRevision } from "@/lib/schemas/briefready";

describe("ScopeGap suppression, Composer, Readiness, and Revision Reducer", () => {
  it("suppresses hosting/shipping/catalogue gaps for a logo design commission", () => {
    const issues = buildPrioritizedIssues({
      category: "design",
      sourceText: "Design a clean minimalist logo for my coffee brand.",
      claims: [],
      evidence: {},
      extractedContradictions: [],
      extractedGaps: [
        {
          category: "shipping_fulfilment",
          title: "Shipping method",
          rationale: "Irrelevant",
          question: "How will you ship?",
          blocksEstimate: false,
          impactsScope: true,
          impactsScheduleOrBudget: false,
          impactsAcceptance: false,
        },
      ],
    });

    const categories = issues.map((i) => i.category);
    expect(categories).not.toContain("shipping_fulfilment");
    expect(categories).not.toContain("hosting_domain");
    expect(categories).not.toContain("catalogue_scope");
    expect(categories).toContain("deliverable_formats");
  });

  it("suppresses shipping questions for digital-only stores", () => {
    const issues = buildPrioritizedIssues({
      category: "ecommerce",
      sourceText: "Build a digital-only ebook store with downloadable PDFs and online payments.",
      claims: [],
      evidence: {},
      extractedContradictions: [],
      extractedGaps: [],
    });
    expect(issues.map((i) => i.category)).not.toContain("shipping_fulfilment");
  });

  it("keeps optional and excluded items out of mandatory checklist and marks unresolved fields To be confirmed", () => {
    const rev: ProjectRevision = {
      schemaVersion: SCHEMA_VERSION,
      projectId: "proj-1",
      revisionId: "rev-1",
      parentRevisionId: null,
      projectTitle: "Bakery Website",
      projectSummary: "Four-page bakery site.",
      category: "website",
      sources: [
        {
          id: "src-1",
          version: 1,
          type: "original_client",
          label: "Original",
          originalText:
            "Build a four-page bakery website. We'll send the photos. Maybe add a gallery later. No online ordering at launch.",
          redactedText:
            "Build a four-page bakery website. We'll send the photos. Maybe add a gallery later. No online ordering at launch.",
          redactionSegments: [],
          createdAt: new Date().toISOString(),
        },
      ],
      evidence: {},
      claims: [
        {
          id: "REQ-001",
          type: "deliverable",
          actor: "builder",
          statement: "Build a four-page bakery website",
          status: "confirmed",
          modality: "mandatory",
          evidenceIds: [],
          provenance: "original_client",
          verificationState: "exact_and_supported",
          relations: [],
          contradictionIds: [],
          userReviewed: false,
          revision: 1,
        },
        {
          id: "REQ-002",
          type: "responsibility",
          actor: "client",
          statement: "Client supplies product photos",
          status: "confirmed",
          modality: "mandatory",
          evidenceIds: [],
          provenance: "original_client",
          verificationState: "exact_and_supported",
          relations: [],
          contradictionIds: [],
          userReviewed: false,
          revision: 1,
        },
        {
          id: "REQ-003",
          type: "functional",
          actor: "builder",
          statement: "Photo gallery",
          status: "unclear",
          modality: "optional",
          evidenceIds: [],
          provenance: "original_client",
          verificationState: "exact_and_supported",
          relations: [],
          contradictionIds: [],
          userReviewed: false,
          revision: 1,
        },
        {
          id: "REQ-004",
          type: "functional",
          actor: "builder",
          statement: "No online ordering at launch",
          status: "confirmed",
          modality: "excluded",
          evidenceIds: [],
          provenance: "original_client",
          verificationState: "exact_and_supported",
          relations: [],
          contradictionIds: [],
          userReviewed: false,
          revision: 1,
        },
      ],
      issues: [],
      checklistDoneMap: {},
      scopeAlerts: [],
      freeformNotes: "",
      changeSummary: "init",
      createdAt: new Date().toISOString(),
    };

    const brief = composeBrief(rev);
    expect(brief.confirmedDeliverables.map((c) => c.id)).toEqual(["REQ-001"]);
    expect(brief.confirmedFunctionality).toHaveLength(0);
    expect(brief.explicitExclusions.map((c) => c.id)).toEqual(["REQ-004"]);
    expect(brief.optionalOrConditional.map((c) => c.id)).toEqual(["REQ-003"]);
    expect(brief.timelineText).toBe("To be confirmed");
    expect(brief.budgetText).toBe("To be confirmed");

    const owned: ProjectRevision = {...rev, claims: [
      {...rev.claims[0]!, type: "functional", actor: "client", statement: "Client configures email"},
      {...rev.claims[1]!, type: "functional", actor: "third_party", statement: "Agency sets up analytics", status: "confirmed", verificationState: "manually_attested", modality: "mandatory"},
    ]};
    const objective = composeBrief({...rev, claims: [{...rev.claims[0]!, type:"objective", statement:"For a fundraiser"}]});
    expect(objective.overview).toBe("For a fundraiser");
    expect(objective.confirmedDeliverables).toEqual([]);
    const split = composeBrief(owned);
    expect(split.confirmedFunctionality).toEqual([]);
    expect(split.clientResponsibilities[0]?.statement).toBe("Client configures email");
    expect(split.thirdPartyResponsibilities[0]?.statement).toBe("Agency sets up analytics");
    const md = exportBriefToMarkdown(rev);
    expect(md).not.toMatch(/REQ-|rev-|Revision:/);
    expect(md).toContain("- [ ] Build a four-page bakery website");
    expect(md).toContain("**Timeline:** To be confirmed");
    expect(md).toContain("## Explicit Out-of-Scope / Launch Exclusions");
  });

  it("invalidates stale verification on edit, separates user decisions, and supports undo", () => {
    const manual = createManualRevision("Build a four-page bakery website.");
    const timelineIssue = manual.issues.find((i) => i.category === "timeline")!;

    // User decision keeps the client timeline issue open
    const afterUserDecision = applyManualClarificationToRevision(manual, {
      issueId: timelineIssue.id,
      answerText: "Maybe 15 Feb 2027",
      author: "user_decision",
    });
    expect(afterUserDecision.issues.find((i) => i.id === timelineIssue.id)?.state).toBe("open");
    expect(afterUserDecision.claims.at(-1)?.provenance).toBe("user_decision");

    // Client reply resolves the timeline issue
    const afterClientReply = applyManualClarificationToRevision(manual, {
      issueId: timelineIssue.id,
      answerText: "Launch by 15 February 2027",
      confirmedAnswer: true,
      author: "client_clarification",
    });
    expect(afterClientReply.issues.find((i) => i.id === timelineIssue.id)?.state).toBe("resolved");

    const edited = editClaimInRevision(afterClientReply, afterClientReply.claims[0]!.id, {
      statement: "Launch by 20 February 2027",
    });
    expect(edited.claims[0]?.verificationState).toBe("stale_after_edit");

    let hist = pushRevision(INITIAL_HISTORY_STATE, manual);
    hist = pushRevision(hist, afterClientReply);
    expect(hist.present?.revisionId).toBe("rev-2");
    hist = undoRevision(hist);
    expect(hist.present?.revisionId).toBe("rev-1");

    // Conflict blocks readiness regardless of resolved items
    const conflicted: ProjectRevision = {
      ...afterClientReply,
      issues: [
        {
          id: "ISS-999",
          kind: "contradiction",
          category: "contradiction",
          title: "Offline vs Sync conflict",
          rationale: "Conflicting requirements",
          question: "Which governs launch?",
          suggestedOptions: [],
          participatingClaimIds: [],
          evidenceIds: [],
          priorityScore: 12,
          scoreReasons: ["Conflicting scope"],
          firstSourceOffset: 0,
          state: "open",
        },
      ],
    };
    expect(computeReadiness(conflicted).statusLabel).toBe("Blocked by conflict");
  });
});
