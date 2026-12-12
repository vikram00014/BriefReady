"use client";

import { MessageSquareText, Quote, ShieldCheck, AlertTriangle } from "lucide-react";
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
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [activeEvidence?.id, activeEvidence?.start]);

  return (
    <div ref={containerRef} className="space-y-4">
      {sources.map((src) => {
        const isActiveSource = activeEvidence?.sourceId === src.id;
        const badgeLabel =
          src.type === "original_client"
            ? "Original message"
            : src.type === "client_clarification"
              ? "Client reply"
              : "Your note";

        const badgeClass =
          src.type === "original_client"
            ? "bg-[var(--surface-subtle)] text-[var(--muted)]"
            : src.type === "client_clarification"
              ? "bg-[var(--success-bg)] text-[var(--success-ink)]"
              : "bg-[var(--amber-bg)] text-[var(--amber-ink)]";

        const displayText =
          isActiveSource && activeEvidence?.representation === "redacted"
            ? src.redactedText
            : src.originalText;

        return (
          <article key={src.id} className="card-surface p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquareText className="h-4 w-4 text-[var(--emerald)]" aria-hidden="true" />
                <span className="text-xs font-semibold text-[var(--ink)]">{src.label}</span>
              </div>
              <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${badgeClass}`}>
                {badgeLabel}
              </span>
            </div>

            <div className="whitespace-pre-wrap text-[15px] leading-relaxed text-[var(--ink)]">
              {renderHighlightedSource(displayText, isActiveSource ? activeEvidence : null, activeClaim)}
            </div>

            {src.redactionSegments.length > 0 && (
              <p className="mt-3 border-t border-[var(--mist-soft)] pt-2.5 text-xs text-[var(--muted)]">
                {src.redactionSegments.length} sensitive detail(s) masked before AI review; full wording stays on your
                device.
              </p>
            )}
          </article>
        );
      })}

      {/* Source Evidence Card (plain language, with technical offset tucked inside disclosure) */}
      {activeClaim && (
        <div className="rounded-2xl border border-[var(--mist)] bg-[var(--surface)] p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink)]">
              <Quote className="h-3.5 w-3.5 text-[var(--emerald)]" aria-hidden="true" />
              Source evidence
            </span>

            {activeClaim.verificationState === "exact_and_supported" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--success-bg)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--success-ink)]">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Verified in message
              </span>
            )}
            {activeClaim.verificationState === "contradicted" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--danger-bg)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--danger-ink)]">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                Conflicts with message
              </span>
            )}
            {activeClaim.verificationState === "stale_after_edit" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--amber-bg)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--amber-ink)]">
                Edited by you
              </span>
            )}
            {activeClaim.verificationState === "verifier_unavailable" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--neutral-bg)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--neutral-ink)]">
                Matched · Needs quick review
              </span>
            )}
          </div>

          {activeEvidence && activeEvidence.occurrenceState !== "not_found" ? (
            <div className="space-y-2 text-xs text-[var(--ink)]">
              <p className="m-0 rounded-lg bg-[var(--surface-subtle)] px-3 py-2 text-sm text-[var(--ink)]">
                &ldquo;{activeEvidence.quote}&rdquo;
              </p>

              {activeEvidence.occurrenceState === "ambiguous" &&
                activeEvidence.candidateOffsets &&
                onSelectOccurrence && (
                  <div className="mt-2 rounded-lg border border-[#ebd3a7] bg-[var(--amber-bg)]/60 p-2.5">
                    <p className="m-0 mb-1.5 text-xs font-medium text-[var(--amber-ink)]">
                      This phrase appears more than once — pick the exact match:
                    </p>
                    <div className="space-y-1">
                      {activeEvidence.candidateOffsets.map((cand) => (
                        <button
                          key={`${cand.start}-${cand.end}`}
                          type="button"
                          onClick={() => onSelectOccurrence(activeEvidence.id, cand.start, cand.end)}
                          className="pressable block w-full cursor-pointer rounded-md border border-[var(--mist)] bg-[var(--surface)] px-2.5 py-1.5 text-left text-xs hover:bg-[var(--surface-subtle)]"
                        >
                          {cand.preview}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

              <details className="pt-1 text-[11px] text-[var(--muted)]">
                <summary className="cursor-pointer select-none font-medium hover:text-[var(--ink)]">
                  Technical details
                </summary>
                <p className="mt-1 mb-0 font-mono">
                  {activeClaim.id} · {activeEvidence.sourceId} · offsets [{activeEvidence.start}, {activeEvidence.end}) ·{" "}
                  {activeEvidence.representation}
                </p>
              </details>
            </div>
          ) : (
            <p className="m-0 text-xs text-[var(--amber-ink)]">
              No exact supporting quote was found for this item. Review or edit it before adding to your quote.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
