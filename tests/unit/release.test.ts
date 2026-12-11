import { describe, expect, it } from "vitest";
import { createManualRevision, editClaimInRevision } from "@/lib/state/revisionReducer";
import { runDeterministicClaimChecks } from "@/lib/analysis/evidenceLock";
import { exportBriefToMarkdown } from "@/lib/analysis/composer";
import { buildRedaction } from "@/lib/privacy/redactor";

describe("release integrity", () => {
  it("invalidates verification after changing the actor", () => {
    const rev = createManualRevision("Design a postcard.");
    const claim = rev.claims[0]!;
    claim.verificationState = "exact_and_supported";
    claim.status = "confirmed";
    const edited = editClaimInRevision(rev, claim.id, { actor: "shared" });
    expect(edited.claims[0]?.verificationState).toBe("stale_after_edit");
    expect(edited.claims[0]?.status).toBe("unclear");
  });

  it("does not turn existing equipment into a commitment to supply it", () => {
    const quote = "We own two projectors";
    expect(runDeterministicClaimChecks({statement:"Supply two projectors", claimType:"responsibility",
      sourceText:quote, quote, occurrenceState:"unique", modality:"mandatory", suggestedStatus:"confirmed",
      spanStart:0, spanEnd:quote.length}).eligibleForSemanticCheck).toBe(false);
  });

  it("exports user text as literal Markdown content", () => {
    const rev = createManualRevision("Create a timetable.");
    rev.freeformNotes = "<b>draft</b> [details](https://example.org)";
    const markdown = exportBriefToMarkdown(rev);
    expect(markdown).toContain("&lt;b&gt;");
    expect(markdown).not.toContain("[details](");
  });

  it("masks the union of overlapping custom and automatic spans", () => {
    const result = buildRedaction("ABCDEFGHI", [
      {kind: "secret", start: 0, end: 5}, {kind: "manual", start: 2, end: 9}
    ]);
    expect(result.redactedText).toBe(result.segments[0]?.placeholder);
  });
});
