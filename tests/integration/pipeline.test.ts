import { describe, expect, it } from "vitest";
import type { AIProvider } from "@/lib/ai/gemini";
import { isExcessivelyRepetitive, runAnalyzePipeline, runClarifyPipeline } from "@/lib/ai/pipeline";
import { SCHEMA_VERSION } from "@/lib/schemas/briefready";

function createMockProvider(opts?: { mixedReply?: boolean; verifierAvailable?: boolean; answerChoice?: "contradicts" | "insufficient" | "supports" }): AIProvider {
  return {
    async extractStructured({ schema, userPrompt }) {
      if (userPrompt.includes("<FOLLOWUP_MESSAGE>")) {
        const mockClarify = {
          summary: "Client named the four pages and requested extra e-commerce/admin features.",
          resolvedIssueIds: ["ISS-001"],
          newOrUpdatedClaims: [
            {
              localKey: "F1",
              type: "deliverable",
              actor: "builder",
              statement: "Build Home, Menu, About, and Contact pages",
              suggestedStatus: "confirmed",
              modality: "mandatory",
              exactQuote: "Home, Menu, About, and Contact",
              comparator: "exact",
              numericValue: "4",
              unit: "pages",
              currency: null,
              excludedSubject: null,
              ambiguityReason: null,
            },
            ...(opts?.mixedReply ? [{
              localKey: "F2", type: "budget", actor: "unspecified", statement: "Budget is 500 euros",
              exactQuote: "Budget is 500 euros", suggestedStatus: "confirmed", modality: "mandatory",
              comparator: "exact", numericValue: "500", unit: null, currency: "EUR",
              excludedSubject: null, ambiguityReason: null,
            }] : []),
          ],
          contradictionsWithExisting: opts?.mixedReply ? [{
            existingClaimId: "previous", newClaimKey: "F1", explanation: "Different pages", suggestedQuestion: "Which pages?"
          }] : [],
          scopeExpansion: {
            detected: true,
            severity: "major_expansion",
            addedItems: ["Customer accounts", "Online checkout", "Admin panel"],
            affectedAreas: ["Development effort", "Budget", "Timeline"],
            suggestedClientReply:
              "Thanks for sharing these additions! Since customer accounts, checkout, and an admin panel expand our original 4-page scope, I will share an updated effort and timeline before we proceed.",
          },
        };
        return { data: schema.parse(mockClarify), model: "mock-flash-lite", attempts: 1 };
      }

      const mockExtract = {
        projectTitle: "Bakery Four-Page Website",
        inferredCategory: "website",
        projectSummary: "A four-page bakery website where the client supplies photos.",
        claims: [
          {
            localKey: "C1",
            type: "deliverable",
            actor: "builder",
            statement: "Build a four-page bakery website",
            suggestedStatus: "confirmed",
            modality: "mandatory",
            exactQuote: "four-page bakery website",
            comparator: "exact",
            numericValue: "4",
            unit: "pages",
            currency: null,
            excludedSubject: null,
            ambiguityReason: null,
          },
          {
            localKey: "C2",
            type: "functional",
            actor: "builder",
            statement: "Integrate Stripe checkout",
            suggestedStatus: "confirmed",
            modality: "mandatory",
            exactQuote: "four-page bakery website",
            comparator: null,
            numericValue: null,
            unit: null,
            currency: null,
            excludedSubject: null,
            ambiguityReason: null,
          },
          {
            localKey: "C3",
            type: "functional",
            actor: "builder",
            statement: "Add photo gallery",
            suggestedStatus: "confirmed",
            modality: "mandatory",
            exactQuote: "Maybe add a gallery later",
            comparator: null,
            numericValue: null,
            unit: null,
            currency: null,
            excludedSubject: null,
            ambiguityReason: null,
          },
        ],
        contradictions: [],
        missingDecisions: [
          {
            category: "page_scope",
            title: "Which four pages are needed",
            rationale: "Page names size the layout and components.",
            question: "Which four pages do you need at launch?",
            suggestedOptions: ["Home, Menu, About, Contact"],
            blocksEstimate: true,
            impactsScope: true,
            impactsScheduleOrBudget: true,
            impactsAcceptance: false,
          },
        ],
      };

      return { data: schema.parse(mockExtract), model: "mock-flash-lite", attempts: 1 };
    },

    async verifyClaimsBatch({ questions }) {
      if (opts?.verifierAvailable === false) {
        return {
          available: false,
          model: "mock-decision-1",
          verdicts: {},
          warning: "Verifier offline",
        };
      }
      const verdicts: Record<
        string,
        {
          choice: "supports" | "contradicts" | "insufficient";
          confidence: number;
          probabilities: { supports: number; contradicts: number; insufficient: number };
        }
      > = {};
      for (const q of questions) {
        verdicts[q.id] = {
          choice: q.issueQuestion ? opts?.answerChoice ?? "supports" : "supports",
          confidence: 0.99,
          probabilities: { supports: 0.99, contradicts: 0.005, insufficient: 0.005 },
        };
      }
      return { available: true, model: "mock-decision-1", verdicts };
    },
  };
}

describe("Requirement Compiler integration pipeline (mocked provider)", () => {
  it("confirms grounded claims, blocks hallucinated Stripe, and keeps optional gallery out of confirmed scope", async () => {
    const source =
      "Build a four-page bakery website. We'll send the photos. Maybe add a gallery later. No online ordering at launch.";
    const res = await runAnalyzePipeline(
      {
        schemaVersion: SCHEMA_VERSION,
        operationId: "op-test-1",
        sourceId: "src-1",
        redactedText: source,
      },
      "req-test-1",
      createMockProvider({ verifierAvailable: true })
    );

    const claims = res.revision.claims;
    expect(claims[0]?.status).toBe("confirmed");
    expect(claims[0]?.verificationState).toBe("exact_and_supported");
    // Hallucinated Stripe caught by deterministic vendor guard!
    expect(claims[1]?.status).toBe("unclear");
    expect(claims[1]?.verificationState).toBe("insufficient_support");
    // Optional gallery forced to optional + unclear!
    expect(claims[2]?.modality).toBe("optional");
    expect(claims[2]?.status).toBe("unclear");
  });

  it("handles semantic verifier outage honestly without falsely marking claims AI-verified", async () => {
    const res = await runAnalyzePipeline(
      {
        schemaVersion: SCHEMA_VERSION,
        operationId: "op-test-2",
        sourceId: "src-2",
        redactedText: "Build a four-page bakery website. Maybe add a gallery later.",
      },
      "req-test-2",
      createMockProvider({ verifierAvailable: false })
    );
    expect(res.revision.metadata?.mode).toBe("ai_unverified");
    expect(res.revision.claims[0]?.verificationState).toBe("verifier_unavailable");
    expect(res.revision.claims[0]?.status).toBe("unclear");
  });

  it("runs Clarification Loop & Scope Guardian change detection cleanly", async () => {
    const proposal = await runClarifyPipeline(
      {
        schemaVersion: SCHEMA_VERSION,
        operationId: "op-clr-1",
        baseRevisionId: "rev-1",
        mode: "scope_check",
        author: "client_clarification",
        sourceId: "src-2",
        redactedClarificationText:
          "The four pages are Home, Menu, About, and Contact. Also add customer accounts, online checkout, and an admin panel.",
        category: "website",
        existingClaims: [],
        openIssues: [
          {
            id: "ISS-001",
            kind: "missing_decision",
            category: "page_scope",
            title: "Page scope",
            question: "Which four pages?",
          },
        ],
      },
      createMockProvider({ verifierAvailable: true })
    );

    expect(proposal.resolvedIssueIds).toContain("ISS-001");
    expect(proposal.scopeAlert?.severity).toBe("major_expansion");
    expect(proposal.scopeAlert?.addedItems).not.toContain("Admin panel");
  });

  it("settles only a separately verified budget when page instructions conflict", async () => {
    const proposal = await runClarifyPipeline({
      schemaVersion: SCHEMA_VERSION, operationId: "op-mixed", baseRevisionId: "rev-1", mode: "scope_check",
      author: "client_clarification", sourceId: "source-mixed", category: "website",
      redactedClarificationText: "The four pages are Home, Menu, About, and Contact. Budget is 500 euros.",
      existingClaims: [{id:"previous", type:"deliverable", actor:"builder", statement:"Build two pages", status:"confirmed", modality:"mandatory"}],
      openIssues: [
        {id:"ISS-001", kind:"missing_decision", category:"page_scope", title:"Pages", question:"Which pages?"},
        {id:"ISS-002", kind:"missing_decision", category:"budget", title:"Budget", question:"What is the budget?"}
      ],
    }, createMockProvider({mixedReply:true}));
    expect(proposal.contradictedClaimIds).toEqual(["previous"]);
    expect(proposal.resolvedIssueIds).toEqual(["ISS-002"]);
  });

  it.each(["Not sure yet.", "The postcards are teal.", "Possibly the home page."])("keeps the question open for %s", async reply => {
    const proposal = await runClarifyPipeline({
      schemaVersion: SCHEMA_VERSION, operationId: "reply-check", baseRevisionId: "rev-1",
      mode: "answer", author: "client_clarification", targetIssueId: "ISS-001", sourceId: "reply",
      redactedClarificationText: reply, category: "website", existingClaims: [],
      openIssues: [{id: "ISS-001", kind: "missing_decision", category: "page_scope", title: "Pages", question: "Which four pages?"}]
    }, createMockProvider({answerChoice: "insufficient"}));
    expect(proposal.resolvedIssueIds).toEqual([]);
  });

  it("rejects excessively repetitive spam input before API dispatch", () => {
    expect(isExcessivelyRepetitive("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")).toBe(true);
    expect(isExcessivelyRepetitive("Build a four-page bakery website with photos.")).toBe(false);
  });
});
