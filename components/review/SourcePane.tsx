"use client";

import { FileText, Quote, ShieldCheck, AlertTriangle } from "lucide-react";
import { useEffect, useRef } from "react";
import type { EvidenceSpan, RequirementClaim, SourceRecord } from "@/lib/schemas/briefready";

interface SourcePaneProps {
  sources: SourceRecord[];
  activeClaim: RequirementClaim | null;
  activeEvidence: EvidenceSpan | null;
  onSelectOccurrence?: (evidenceId: string, start: number, end: number) => void;
}

function renderHighlightedSource(
  text: string,
  span: EvidenceSpan | null,
  claim: RequirementClaim | null
) {
  if (!span || span.occurrenceState === "not_found" || span.end <= span.start || span.end > text.length) {
    return <span>{text}</span>;
  }

  const before = text.slice(0, span.start);
  const match = text.slice(span.start, span.end);
  const after = text.slice(span.end);

  const markClass =
    claim?.verificationState === "contradicted"
      ? "evidence-conflict"
      : claim?.status === "confirmed"
        ? "evidence-active"
        : "evidence-unclear";

  return (
    <>
      <span>{before}</span>
      <mark className={markClass} data-active-evidence="true">
        {match}
      </mark>
      <span>{after}</span>
    </>
  );
}

export function SourcePane({
  sources,
  activeClaim,
  activeEvidence,
  onSelectOccurrence,
}: SourcePaneProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current?.querySelector<HTMLElement>('[data-active-evidence="true"]');
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [activeEvidence?.id, activeEvidence?.start]);

  return (
    <div ref={containerRef} className="space-y-4">
      {sources.map((src) => {
        const isActiveSource = activeEvidence?.sourceId === src.id;
        const badgeLabel =
          src.type === "original_client"
            ? "Original client message"
            : src.type === "client_clarification"
              ? "Client clarification"
              : "Proposed by you";

        const badgeClass =
          src.type === "original_client"
            ? "bg-[var(--stone)] text-[var(--deep)] border-[var(--line)]"
            : src.type === "client_clarification"
              ? "bg-[var(--mint)] text-[var(--mint-ink)] border-[#97c9aa]"
              : "bg-[var(--amber-bg)] text-[var(--amber-ink)] border-[#dcc17a]";

        // Display originalText locally (or redactedText if custom edit prevented exact mapping)
        const displayText =
          isActiveSource && activeEvidence?.representation === "redacted"
            ? src.redactedText
            : src.originalText;

        return (
          <article
            key={src.id}
            className="rounded-lg border border-[var(--line)] bg-[var(--paper-elevated)] p-4 shadow-xs"
          >
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-[var(--green)]" aria-hidden="true" />
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--green)]">
                  {src.label}
                </span>
              </div>
              <span className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${badgeClass}`}>
                {badgeLabel}
              </span>
            </div>

            <div className="whitespace-pre-wrap font-serif text-[15px] leading-relaxed text-[var(--ink)]">
              {renderHighlightedSource(displayText, isActiveSource ? activeEvidence : null, activeClaim)}
            </div>

            {src.redactionSegments.length > 0 && (
              <p className="mt-2.5 border-t border-[var(--line-soft)] pt-2 text-[11px] text-[var(--muted)]">
                Privacy Shield masked {src.redactionSegments.length} item(s) before AI processing; full wording stays
                strictly in your browser.
              </p>
            )}
          </article>
        );
      })}

      {/* Evidence Receipt Card */}
      {activeClaim && (
        <div className="rounded-lg border border-[var(--line)] bg-[var(--stone)] p-4">
          <div className="mb-1.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--deep)]">
            <Quote className="h-3.5 w-3.5 text-[var(--green)]" aria-hidden="true" />
            Evidence Receipt · {activeClaim.id}
          </div>

          {activeEvidence && activeEvidence.occurrenceState !== "not_found" ? (
            <div className="space-y-2 text-xs text-[var(--ink)]">
              <p className="m-0">
                <span className="font-semibold">Cited phrase:</span> &ldquo;{activeEvidence.quote}&rdquo;
              </p>
              <p className="m-0 font-mono text-[11px] text-[var(--muted)]">
                Source: {activeEvidence.sourceId} · UTF-16 offsets [{activeEvidence.start}, {activeEvidence.end}) ·{" "}
                {activeEvidence.representation} text
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {activeClaim.verificationState === "exact_and_supported" && (
                  <span className="inline-flex items-center gap-1 rounded bg-[var(--mint)] px-2 py-0.5 text-[11px] font-semibold text-[var(--mint-ink)]">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Exact span matched · Semantically supported
                  </span>
                )}
                {activeClaim.verificationState === "contradicted" && (
                  <span className="inline-flex items-center gap-1 rounded bg-[var(--danger-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--danger-ink)]">
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    Contradiction flagged
                  </span>
                )}
                {activeClaim.verificationState === "stale_after_edit" && (
                  <span className="inline-flex items-center gap-1 rounded bg-[var(--amber-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--amber-ink)]">
                    Edited by you — prior AI verification cleared
                  </span>
                )}
                {activeClaim.verificationState === "verifier_unavailable" && (
                  <span className="inline-flex items-center gap-1 rounded bg-[var(--neutral-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--neutral-ink)]">
                    Exact span matched · Semantic verifier unavailable (human review needed)
                  </span>
                )}
              </div>

              {activeEvidence.occurrenceState === "ambiguous" &&
                activeEvidence.candidateOffsets &&
                onSelectOccurrence && (
                  <div className="mt-2 rounded border border-[#d7c28a] bg-[var(--paper)] p-2.5">
                    <p className="m-0 mb-1.5 text-[11px] font-semibold text-[var(--amber-ink)]">
                      This phrase appears multiple times — select the exact occurrence:
                    </p>
                    <div className="space-y-1">
                      {activeEvidence.candidateOffsets.map((cand) => (
                        <button
                          key={`${cand.start}-${cand.end}`}
                          type="button"
                          onClick={() => onSelectOccurrence(activeEvidence.id, cand.start, cand.end)}
                          className="pressable block w-full cursor-pointer rounded border border-[var(--line-soft)] px-2 py-1 text-left font-mono text-[11px] hover:bg-[var(--stone)]"
                        >
                          [{cand.start}, {cand.end}): {cand.preview}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
            </div>
          ) : (
            <p className="m-0 text-xs text-[var(--amber-ink)]">
              No exact verbatim quote was verified for this claim. Review or edit before committing to scope.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
