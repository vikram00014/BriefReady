import { describe, expect, it } from "vitest";
import { reserveOperationSlot, resetQuotaStateForTests } from "@/lib/ai/quota";
import { composeBrief, exportBriefToMarkdown } from "@/lib/analysis/composer";
import { locateExactEvidence, runDeterministicClaimChecks } from "@/lib/analysis/evidenceLock";
import { buildPrioritizedIssues, sanitizeUserFacingText } from "@/lib/analysis/scopeGap";
import { autoRedact } from "@/lib/privacy/redactor";
import { inferCategoryHeuristically } from "@/lib/profiles";
import {
  applyClarificationToRevision,
  hydrateLocalOriginalSource,
  createManualRevision,
} from "@/lib/state/revisionReducer";
import type { ProjectRevision, RequirementClaim } from "@/lib/schemas/briefready";

describe("Round 2 Production Quality Audit regressions", () => {
  it("preserves explicit high-level objective ('Build a website') when surrounding sentence has vague modifiers ('modern', 'quickly')", () => {
    const source = "Build a modern website quickly.";
    const loc = locateExactEvidence(source, source);
    const check = runDeterministicClaimChecks({
      statement: "Build a website",
      claimType: "objective",
      suggestedStatus: "confirmed",
      modality: "mandatory",
      quote: source,
      sourceText: source,
      occurrenceState: loc.occurrenceState,
      spanStart: loc.start,
      spanEnd: loc.end,
    });
    expect(check.status).toBe("confirmed");
    expect(check.modality).toBe("mandatory");

    // Meanwhile the vague modifier claim stays unclear
    const modernLoc = locateExactEvidence(source, "modern");
    const modernCheck = runDeterministicClaimChecks({
      statement: "The website should be modern",
      claimType: "non_functional",
      suggestedStatus: "unclear",
      modality: "mandatory",
      quote: "modern",
      sourceText: source,
      occurrenceState: modernLoc.occurrenceState,
      spanStart: modernLoc.start,
      spanEnd: modernLoc.end,
    });
    expect(modernCheck.status).toBe("unclear");
  });

  it("preserves non-numeric deliverable ('Produce wedding highlight reels') even when enclosing clause mentions '(around 2 minutes each)'", () => {
    const source = "We need 3-5 wedding photography highlight reels (around 2 minutes each).";
    const loc = locateExactEvidence(source, "wedding photography highlight reels");
    const check = runDeterministicClaimChecks({
      statement: "Produce wedding photography highlight reels",
      claimType: "deliverable",
      suggestedStatus: "confirmed",
      modality: "mandatory",
      quote: "wedding photography highlight reels",
      sourceText: source,
      occurrenceState: loc.occurrenceState,
      spanStart: loc.start,
      spanEnd: loc.end,
    });
    expect(check.status).toBe("confirmed");
    expect(inferCategoryHeuristically(source)).toBe("other");
  });

  it("flags Hinglish urgency wording ('Jaldi chahiye') as unclear while keeping explicit page lists satisfied", () => {
    const source =
      "Bhai ek 6-page interior design studio website chahiye — Home, Portfolio, Services, About, Testimonials, Contact. Jaldi chahiye.";
    const jaldiLoc = locateExactEvidence(source, "Jaldi chahiye");
    const jaldiCheck = runDeterministicClaimChecks({
      statement: "Deliver urgently (Jaldi)",
      claimType: "timeline",
      suggestedStatus: "confirmed",
      modality: "mandatory",
      quote: "Jaldi chahiye",
      sourceText: source,
      occurrenceState: jaldiLoc.occurrenceState,
      spanStart: jaldiLoc.start,
      spanEnd: jaldiLoc.end,
    });
    expect(jaldiCheck.status).toBe("unclear");

    const issues = buildPrioritizedIssues({
      category: "website",
      sourceText: source,
      claims: [],
      evidence: {},
      extractedContradictions: [],
      extractedGaps: [],
    });
    expect(issues.map((i) => i.category)).not.toContain("page_scope");
  });

  it("strips internal identifiers like Claim C2/C3 and merges duplicate conflict clarification questions", () => {
    expect(
      sanitizeUserFacingText("Claims C2 and C3 disagree: Claim C2 says offline (C2) while REQ-003 says cloud sync.")
    ).not.toMatch(/\b(?:Claim\s*)?C\d+\b|\bREQ-\d+\b/i);

    const claims: RequirementClaim[] = [
      {
        id: "REQ-002",
        type: "functional",
        actor: "builder",
        statement: "Work 100% offline with zero cloud sync",
        status: "unclear",
        modality: "mandatory",
        evidenceIds: [],
        provenance: "original_client",
        verificationState: "contradicted",
        relations: [],
        contradictionIds: ["REQ-003"],
        userReviewed: false,
        revision: 1,
      },
      {
        id: "REQ-003",
        type: "functional",
        actor: "builder",
        statement: "Sync every tap in real time with the cloud",
        status: "unclear",
        modality: "mandatory",
        evidenceIds: [],
        provenance: "original_client",
        verificationState: "contradicted",
        relations: [],
        contradictionIds: ["REQ-002"],
        userReviewed: false,
        revision: 1,
      },
    ];

    const issues = buildPrioritizedIssues({
      category: "mobile",
      sourceText: "Build an app. Must work offline. Must sync in real time.",
      claims,
      evidence: {},
      extractedContradictions: [
        {
          claimIdA: "REQ-002",
          claimIdB: "REQ-003",
          explanation: "Claim C2 requires offline mode while Claim C3 requires real-time cloud sync.",
          suggestedQuestion: "Should the app work offline-first or require real-time cloud sync?",
        },
        // Duplicate pair in reverse order must be merged!
        {
          claimIdA: "REQ-003",
          claimIdB: "REQ-002",
          explanation: "Duplicate conflict entry.",
          suggestedQuestion: "Duplicate question?",
        },
      ],
      extractedGaps: [],
    });

    const conflictIssues = issues.filter((i) => i.kind === "contradiction");
    const ambiguityForConflictingClaims = issues.filter(
      (i) => i.kind === "ambiguity" && i.participatingClaimIds.some((id) => id === "REQ-002" || id === "REQ-003")
    );
    expect(conflictIssues).toHaveLength(1);
    expect(ambiguityForConflictingClaims).toHaveLength(0);
    expect(conflictIssues[0]!.rationale).not.toMatch(/\bClaim\s*C\d+\b/i);
  });

  it("never assumes INR currency in budget suggestions when no currency or USD is stated", () => {
    const usdIssues = buildPrioritizedIssues({
      category: "website",
      sourceText: "Build a website for our US bakery. Budget TBD in USD.",
      claims: [],
      evidence: {},
      extractedContradictions: [],
      extractedGaps: [],
    });
    const budgetIssue = usdIssues.find((i) => i.category === "budget");
    expect(budgetIssue?.suggestedOptions.some((o) => o.includes("₹"))).toBe(false);
    expect(budgetIssue?.suggestedOptions.some((o) => o.includes("$"))).toBe(true);
  });

  it("maps redacted clarification spans back to original text and isolates builder proposals from confirmed brief", () => {
    const original = "Contact priya@example.com for the 4-page site.";
    const red = autoRedact(original);
    const baseRev = createManualRevision(red.redactedText, "website");
    const hydrated = hydrateLocalOriginalSource(baseRev, original, red.segments);
    expect(hydrated.sources[0]!.originalText).toBe(original);

    // Apply a builder proposal via applyClarificationToRevision and verify it never enters confirmed checklist
    const replyOrig = "Email chef@bakery.in to confirm 4 pages: Home, Menu, About, Contact.";
    const replyRed = autoRedact(replyOrig);
    const quoteIdx = replyRed.redactedText.indexOf("Home, Menu, About, Contact");
    const updated = applyClarificationToRevision(
      hydrated,
      {
        operationId: "op-audit-1",
        baseRevisionId: hydrated.revisionId,
        summary: "Recorded builder note",
        resolvedIssueIds: [],
        addedClaims: [
          {
            id: "REQ-099",
            type: "deliverable",
            actor: "builder",
            statement: "Proposed pages: Home, Menu, About, Contact",
            status: "confirmed", // Even if status were set to confirmed, composer MUST isolate provenance=user_decision!
            modality: "mandatory",
            evidenceIds: ["EV-099"],
            provenance: "user_decision",
            verificationState: "manually_attested",
            relations: [],
            contradictionIds: [],
            userReviewed: true,
            revision: 1,
          },
        ],
        addedEvidence: {
          "EV-099": {
            id: "EV-099",
            sourceId: "src-reply",
            quote: "Home, Menu, About, Contact",
            start: quoteIdx,
            end: quoteIdx + "Home, Menu, About, Contact".length,
            representation: "redacted",
            occurrenceState: "unique",
          },
        },
        contradictedClaimIds: [],
        newIssues: [],
        scopeAlert: null,
        extractionModel: "mock-flash-lite",
        verificationAvailable: true,
        latencyMs: 120,
        warnings: [],
      },
      {
        id: "src-reply",
        version: 2,
        type: "user_decision",
        label: "Your note",
        originalText: replyOrig,
        redactedText: replyRed.redactedText,
        redactionSegments: replyRed.segments,
        createdAt: new Date().toISOString(),
      }
    ) as ProjectRevision;

    expect(updated).not.toBeNull();
    // Mapped highlight span matches original unredacted text!
    const mappedEv = updated.evidence["EV-099"]!;
    expect(mappedEv.representation).toBe("original");
    expect(replyOrig.slice(mappedEv.start, mappedEv.end)).toBe("Home, Menu, About, Contact");

    // Builder proposal NEVER enters confirmed deliverables checklist!
    const brief = composeBrief(updated);
    expect(brief.confirmedDeliverables).toHaveLength(0);
    expect(brief.userDecisions).toHaveLength(1);
    const md = exportBriefToMarkdown(updated);
    expect(md).toContain("## Proposed by Builder (Awaiting Client Confirmation)");
    expect(md.split("## Deliverables Checklist")[1]!.split("## Timeline")[0]).not.toContain("Proposed pages");
  });

  it("enforces per-session rate limit and global concurrency cap gracefully", () => {
    resetQuotaStateForTests();
    const slots = [];
    for (let i = 0; i < 4; i++) {
      const s = reserveOperationSlot(`client-${i}`);
      expect(s.allowed).toBe(true);
      slots.push(s);
    }
    // 5th concurrent request hits MAX_GLOBAL_CONCURRENCY=4
    const overflow = reserveOperationSlot("client-overflow");
    expect(overflow.allowed).toBe(false);
    expect(overflow.retryAfterSeconds).toBeGreaterThan(0);
    slots.forEach((s) => s.release());

    // Rapid sequential requests from same IP hit per-minute ceiling (6/min)
    for (let i = 0; i < 6; i++) {
      const s = reserveOperationSlot("same-ip");
      expect(s.allowed).toBe(true);
      s.release();
    }
    const seventh = reserveOperationSlot("same-ip");
    expect(seventh.allowed).toBe(false);
    expect(seventh.retryAfterSeconds).toBeGreaterThan(0);
    resetQuotaStateForTests();
  });
});
