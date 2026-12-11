import type { RedactionSegment } from "@/lib/schemas/briefready";

export interface RawDetection {
  kind: RedactionSegment["kind"];
  start: number;
  end: number;
  value: string;
}

const DETECTORS: Array<{ kind: RedactionSegment["kind"]; regex: RegExp }> = [
  // Credential-bearing URLs: https://user:pass@host
  {
    kind: "credential_url",
    regex: /\bhttps?:\/\/[^\s/@]+:[^\s/@]+@[^\s]+/gi,
  },
  // API keys / secrets (OpenAI, Gemini AIza, GitHub, Stripe, Bearer tokens)
  {
    kind: "secret",
    regex:
      /\b(?:AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z_-]{20,}|ghp_[0-9A-Za-z]{20,}|Bearer\s+[0-9A-Za-z._-]{20,}|AQ\.[0-9A-Za-z._-]{20,})\b/g,
  },
  // Email addresses
  {
    kind: "email",
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
  },
  // Phone numbers (international, Indian +91, 10-digit with separators)
  {
    kind: "phone",
    regex: /(?<!\w)(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}|\d{5}[\s.-]?\d{5})(?!\w)/g,
  },
  // Recognisable IDs: Indian PAN (ABCDE1234F) or 16-digit card-like groups
  {
    kind: "identifier",
    regex: /\b(?:[A-Z]{5}\d{4}[A-Z]|(?:\d{4}[\s-]){3}\d{4})\b/g,
  },
];

const KIND_PREFIX: Record<RedactionSegment["kind"], string> = {
  email: "EMAIL",
  phone: "PHONE",
  secret: "SECRET",
  credential_url: "CREDENTIAL_URL",
  identifier: "ID",
  manual: "REDACTED",
};

/**
 * Detects recognisable sensitive patterns and returns sorted, non-overlapping spans.
 */
export function detectSensitiveSpans(text: string): RawDetection[] {
  const found: RawDetection[] = [];

  for (const { kind, regex } of DETECTORS) {
    regex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const value = match[0];
      const start = match.index;
      const end = start + value.length;
      if (end > start) {
        found.push({ kind, start, end, value });
      }
    }
  }

  // Sort by start asc, then longer span first so overlapping spans keep the more specific one
  found.sort((a, b) => a.start - b.start || b.end - a.end);

  const nonOverlapping: RawDetection[] = [];
  let cursor = 0;
  for (const item of found) {
    if (item.start >= cursor) {
      nonOverlapping.push(item);
      cursor = item.end;
    } else if (item.end > cursor) {
      const prior = nonOverlapping[nonOverlapping.length - 1]!;
      prior.end = cursor = item.end;
      prior.value = text.slice(prior.start, cursor);
    }
  }
  return nonOverlapping;
}

export interface RedactionResult {
  originalText: string;
  redactedText: string;
  segments: RedactionSegment[];
}

/**
 * Builds collision-safe placeholders and reversible segment offsets strictly in the browser.
 */
export function buildRedaction(
  originalText: string,
  spans: Array<{ kind: RedactionSegment["kind"]; start: number; end: number }>
): RedactionResult {
  // Normalize & drop invalid/overlapping spans
  const sorted = [...spans]
    .filter((s) => s.start >= 0 && s.end > s.start && s.end <= originalText.length)
    .sort((a, b) => a.start - b.start || b.end - a.end);

  const clean: typeof sorted = [];
  let lastEnd = 0;
  for (const s of sorted) {
    if (s.start >= lastEnd) {
      clean.push({ ...s });
      lastEnd = s.end;
    } else if (s.end > lastEnd) {
      clean[clean.length - 1]!.end = lastEnd = s.end;
    }
  }

  const counters: Record<string, number> = {};
  const segments: RedactionSegment[] = [];
  let redactedText = "";
  let origCursor = 0;

  for (const span of clean) {
    redactedText += originalText.slice(origCursor, span.start);

    const prefix = KIND_PREFIX[span.kind];
    let n = (counters[prefix] ?? 0) + 1;
    let placeholder = `[${prefix}_${n}]`;
    // Collision guard: never collide with literal placeholder text already in the source
    while (originalText.includes(placeholder)) {
      n += 1;
      placeholder = `[${prefix}_${n}]`;
    }
    counters[prefix] = n;

    const redactedStart = redactedText.length;
    redactedText += placeholder;
    const redactedEnd = redactedText.length;

    segments.push({
      id: `red-${segments.length + 1}`,
      kind: span.kind,
      placeholder,
      originalStart: span.start,
      originalEnd: span.end,
      redactedStart,
      redactedEnd,
      originalValue: originalText.slice(span.start, span.end),
    });

    origCursor = span.end;
  }

  redactedText += originalText.slice(origCursor);

  return { originalText, redactedText, segments };
}

export function autoRedact(originalText: string): RedactionResult {
  const detected = detectSensitiveSpans(originalText);
  return buildRedaction(originalText, detected);
}

/**
 * Maps a UTF-16 half-open span [redStart, redEnd) from the redacted text back
 * to exact offsets in the local original text when boundaries do not split a placeholder.
 * Returns null if the span partially cuts across a placeholder (fail-closed).
 */
export function mapRedactedSpanToOriginal(
  redStart: number,
  redEnd: number,
  segments: RedactionSegment[]
): { start: number; end: number } | null {
  if (redStart < 0 || redEnd < redStart) return null;

  for (const seg of segments) {
    const cutsStart = redStart > seg.redactedStart && redStart < seg.redactedEnd;
    const cutsEnd = redEnd > seg.redactedStart && redEnd < seg.redactedEnd;
    if (cutsStart || cutsEnd) {
      return null;
    }
  }

  const mapPoint = (pos: number, isEnd: boolean): number => {
    let delta = 0;
    for (const seg of segments) {
      if (isEnd ? pos >= seg.redactedEnd : pos > seg.redactedStart) {
        if (pos >= seg.redactedEnd) {
          delta += (seg.originalEnd - seg.originalStart) - (seg.redactedEnd - seg.redactedStart);
        }
      }
    }
    return pos + delta;
  };

  return {
    start: mapPoint(redStart, false),
    end: mapPoint(redEnd, true),
  };
}
