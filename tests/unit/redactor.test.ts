import { describe, expect, it } from "vitest";
import { autoRedact, buildRedaction, mapRedactedSpanToOriginal } from "@/lib/privacy/redactor";

describe("Privacy Shield redactor", () => {
  it("masks emails, phones, API keys, and credentialed URLs locally", () => {
    const input =
      "Email me at owner@shop.example or +91 98765 43210. Use https://admin:secret@staging.example.com and key sk-1234567890abcdefghijklmnop.";
    const res = autoRedact(input);

    expect(res.segments.length).toBe(4);
    expect(res.redactedText).not.toContain("owner@shop.example");
    expect(res.redactedText).not.toContain("98765 43210");
    expect(res.redactedText).not.toContain("admin:secret");
    expect(res.redactedText).not.toContain("sk-1234567890");
    expect(res.redactedText).toContain("[EMAIL_1]");
    expect(res.redactedText).toContain("[PHONE_1]");
  });

  it("avoids placeholder collisions when literal [EMAIL_1] appears in original text", () => {
    const input = "Keep literal [EMAIL_1] untouched, redact real@test.example please.";
    const res = autoRedact(input);
    expect(res.segments[0]?.placeholder).toBe("[EMAIL_2]");
    expect(res.redactedText).toContain("Keep literal [EMAIL_1] untouched, redact [EMAIL_2] please.");
  });

  it("maps exact redacted spans back to original offsets and rejects partial placeholder cuts", () => {
    const input = "Reach alice@bakery.example for the four-page bakery website photos.";
    const res = autoRedact(input);
    const phrase = "four-page bakery website";
    const redStart = res.redactedText.indexOf(phrase);
    const redEnd = redStart + phrase.length;

    const mapped = mapRedactedSpanToOriginal(redStart, redEnd, res.segments);
    expect(mapped).not.toBeNull();
    expect(input.slice(mapped!.start, mapped!.end)).toBe(phrase);

    // Partial cut across [EMAIL_1] must return null (fail-closed)
    const seg = res.segments[0]!;
    expect(mapRedactedSpanToOriginal(seg.redactedStart + 2, seg.redactedEnd + 3, res.segments)).toBeNull();
  });

  it("supports manual redaction spans cleanly", () => {
    const input = "Confidential project for Acme Foods.";
    const start = input.indexOf("Acme Foods");
    const res = buildRedaction(input, [{ kind: "manual", start, end: start + 10 }]);
    expect(res.redactedText).toBe("Confidential project for [REDACTED_1].");
  });
});
