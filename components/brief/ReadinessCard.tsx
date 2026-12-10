"use client";

import { AlertOctagon, CheckCircle2, HelpCircle, CircleDashed, ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";
import type { ReadinessSummary } from "@/lib/analysis/readiness";

interface ReadinessCardProps {
  readiness: ReadinessSummary;
}

export function ReadinessCard({ readiness }: ReadinessCardProps) {
  const [expanded, setExpanded] = useState(false);

  const friendlyStatus =
    readiness.statusLabel === "Ready for estimate"
      ? "Ready to quote"
      : readiness.statusLabel === "Blocked by conflict"
        ? "Conflicting details"
        : readiness.statusLabel === "Insufficient information"
          ? "More detail needed"
          : "Needs client answers";

  const badgeClass =
    readiness.statusLabel === "Ready for estimate"
      ? "bg-[var(--success-bg)] text-[var(--success-ink)]"
      : readiness.statusLabel === "Blocked by conflict"
        ? "bg-[var(--danger-bg)] text-[var(--danger-ink)]"
        : "bg-[var(--amber-bg)] text-[var(--amber-ink)]";

  return (
    <section aria-label="Project readiness" className="card-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${badgeClass}`}>
              {friendlyStatus}
            </span>
            <span className="text-sm font-semibold text-[var(--ink)]">
              {readiness.resolvedCount} of {readiness.totalApplicable} key areas settled
            </span>
          </div>

          <div className="mt-2 flex flex-wrap gap-3.5 text-xs text-[var(--muted)]">
            <span className="inline-flex items-center gap-1.5 text-[var(--success-ink)]">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <strong>{readiness.confirmedCount}</strong> Confirmed
            </span>
            <span className="inline-flex items-center gap-1.5 text-[var(--amber-ink)]">
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <strong>{readiness.unclearCount}</strong> Unclear
            </span>
            <span className="inline-flex items-center gap-1.5 text-[var(--neutral-ink)]">
              <CircleDashed className="h-3.5 w-3.5" aria-hidden="true" />
              <strong>{readiness.missingCount}</strong> Missing
            </span>
            {readiness.contradictionCount > 0 && (
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--danger-ink)]">
                <AlertOctagon className="h-3.5 w-3.5" aria-hidden="true" />
                {readiness.contradictionCount} Conflict{readiness.contradictionCount === 1 ? "" : "s"}
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg border border-[var(--mist)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
        >
          <span>Details</span>
          {expanded ? (
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      <div
        className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--neutral-bg)]"
        role="progressbar"
        aria-label="Key project details settled"
        aria-valuenow={readiness.scorePercent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="h-full rounded-full bg-[var(--emerald)] transition-all duration-300"
          style={{ width: `${readiness.scorePercent}%` }}
        />
      </div>

      {readiness.criticalBlockers.length > 0 && (
        <div className="mt-3 rounded-xl border border-[#efc9c7] bg-[var(--danger-bg)] px-3.5 py-2.5 text-xs text-[var(--danger-ink)]">
          <div className="flex items-center gap-1.5 font-semibold">
            <AlertOctagon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Clarify before quoting ({readiness.criticalBlockers.length})
          </div>
          <ul className="mt-1 mb-0 list-disc space-y-0.5 pl-4">
            {readiness.criticalBlockers.map((b, idx) => (
              <li key={idx}>{b}</li>
            ))}
          </ul>
        </div>
      )}

      {expanded && readiness.categories.length > 0 && (
        <ul className="mt-3 grid grid-cols-1 gap-1.5 border-t border-[var(--mist-soft)] pt-3 text-xs sm:grid-cols-2">
          {readiness.categories.map((cat) => (
            <li
              key={cat.id}
              className="flex items-center justify-between gap-2 rounded-lg bg-[var(--surface-subtle)] px-3 py-2"
            >
              <span className="flex items-center gap-1.5 font-medium text-[var(--ink)]">
                <span
                  aria-hidden="true"
                  className={cat.resolved ? "text-[var(--success)]" : "text-[var(--amber)]"}
                >
                  {cat.resolved ? "✓" : "○"}
                </span>
                {cat.label}
              </span>
              <span className="text-[11px] text-[var(--muted)]">
                {cat.resolved ? "Settled" : cat.reason}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
