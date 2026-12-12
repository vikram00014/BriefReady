import { describe, expect, it } from "vitest";
import { createManualRevision, hydrateLocalOriginalSource } from "@/lib/state/revisionReducer";
import { composeBrief } from "@/lib/analysis/composer";

describe("on-device scope suggestions", () => {
  it("anchors counts, dates, budgets and vague phrases to their original offsets", () => {
    const source = "🧁 Build up to four pages. Budget is $400.50. Launch by 12 January. Make it modern.";
    const review = createManualRevision(source);
    expect(review.claims.map(c => c.type)).toEqual(["deliverable", "budget", "timeline", "non_functional"]);
    for (const ev of Object.values(review.evidence)) expect(source.slice(ev.start, ev.end)).toBe(ev.quote);
    expect(review.claims[1]?.statement).toContain("$400.50");
    expect(review.claims.at(-1)?.ambiguityReason).toMatch(/subjective/);
    expect(composeBrief(review).confirmedDeliverables).toEqual([]);
  });

  it("keeps original and edited preview evidence distinct", () => {
    const review = createManualRevision("Build a store.");
    const evidence = Object.fromEntries(Object.entries(review.evidence).map(([id, ev]) =>
      [id, { ...ev, representation: "redacted" as const }]));
    const hydrated = hydrateLocalOriginalSource({ ...review, evidence }, "Build a website.", []);
    expect(Object.values(hydrated.evidence)[0]?.representation).toBe("redacted");
  });

  it("keeps client work and exclusions out of the freelancer checklist", () => {
    const review = createManualRevision("We’ll design the checkout. No shipping at launch. Build a store.");
    expect(review.claims[0]).toMatchObject({type: "responsibility", actor: "client"});
    expect(review.claims[1]).toMatchObject({type: "constraint", modality: "excluded"});
    expect(composeBrief(review).confirmedDeliverables).toEqual([]);
  });

  it("records existing client assets as client-owned and ignores freelancer recruitment", () => {
    const review = createManualRevision("We already have a script. We are looking for an editor. Please edit a 30-second video.");
    expect(review.claims.map(c => c.statement)).toEqual(["We already have a script.", "Please edit a 30-second video."]);
    expect(review.claims[0]?.actor).toBe("client");
    expect(review.claims[1]?.actor).toBe("unspecified");
  });
});
