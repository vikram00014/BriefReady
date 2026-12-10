"use client";

import { Download, Printer, UserCheck, Wrench, Ban, Sparkles } from "lucide-react";
import { CopyButton } from "@/components/ui/CopyButton";
import { composeBrief, exportBriefToMarkdown } from "@/lib/analysis/composer";
import type { ProjectRevision } from "@/lib/schemas/briefready";

interface BriefEditorPanelProps {
  revision: ProjectRevision;
  onUpdateTitle: (title: string) => void;
  onUpdateSummary: (summary: string) => void;
  onUpdateNotes: (notes: string) => void;
  onToggleChecklistItem: (claimId: string) => void;
  onSelectClaim: (claimId: string) => void;
  onCopyFailed?: (text: string) => void;
}

export function BriefEditorPanel({
  revision,
  onUpdateTitle,
  onUpdateSummary,
  onUpdateNotes,
  onToggleChecklistItem,
  onSelectClaim,
  onCopyFailed,
}: BriefEditorPanelProps) {
  const brief = composeBrief(revision);
  const checklistItems = [...brief.confirmedDeliverables, ...brief.confirmedFunctionality];

  const handleDownloadMarkdown = () => {
    const md = exportBriefToMarkdown(revision);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const slug = (revision.projectTitle || "briefready-brief")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
    a.href = url;
    a.download = `${slug || "project-brief"}.md`;
    document.body.append(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Export Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--stone)] p-3">
        <div className="text-xs text-[var(--muted)]">
          Deterministically composed from revision <strong className="font-mono text-[var(--deep)]">{revision.revisionId}</strong>.
          Unresolved fields stay marked <strong>To be confirmed</strong>.
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <CopyButton
            variant="primary"
            size="sm"
            label="Copy complete brief"
            getText={() => exportBriefToMarkdown(revision)}
            onCopyFailed={onCopyFailed}
          />
          <button
            type="button"
            onClick={handleDownloadMarkdown}
            className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md border border-[var(--line)] bg-[var(--paper)] px-2.5 text-xs font-medium text-[var(--deep)] hover:bg-[var(--stone)]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export .md
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md border border-[var(--line)] bg-[var(--paper)] px-2.5 text-xs font-medium text-[var(--deep)] hover:bg-[var(--stone)]"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            Print / PDF
          </button>
        </div>
      </div>

      {/* Editable Document Header */}
      <div className="space-y-3 rounded-lg border border-[var(--line)] bg-[var(--paper-elevated)] p-5 shadow-xs">
        <div>
          <label htmlFor="brief-title-input" className="kicker mb-1 block">
            Editable Project Title
          </label>
          <input
            id="brief-title-input"
            type="text"
            value={revision.projectTitle}
            onChange={(e) => onUpdateTitle(e.target.value)}
            className="font-editorial w-full rounded border border-transparent bg-transparent px-1 py-0.5 text-2xl text-[var(--deep)] hover:border-[var(--line-soft)] focus:border-[var(--line)] focus:bg-[var(--paper)]"
          />
        </div>

        <div>
          <label htmlFor="brief-overview-input" className="kicker mb-1 block">
            Project Overview (Editable)
          </label>
          <textarea
            id="brief-overview-input"
            rows={2}
            value={revision.projectSummary}
            onChange={(e) => onUpdateSummary(e.target.value)}
            className="w-full rounded-md border border-[var(--line-soft)] bg-[var(--paper)] p-2.5 text-sm text-[var(--ink)]"
          />
        </div>

        {/* Timeline & Budget */}
        <div className="grid grid-cols-1 gap-3 border-t border-[var(--line-soft)] pt-4 sm:grid-cols-2">
          <div className="rounded-md bg-[var(--stone)] p-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">Timeline</div>
            <p className="mt-1 mb-0 text-sm font-medium text-[var(--deep)]">{brief.timelineText}</p>
          </div>
          <div className="rounded-md bg-[var(--stone)] p-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">Budget</div>
            <p className="mt-1 mb-0 text-sm font-medium text-[var(--deep)]">{brief.budgetText}</p>
          </div>
        </div>

        {/* Deliverables Checklist */}
        <div className="border-t border-[var(--line-soft)] pt-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="font-editorial m-0 text-base text-[var(--deep)]">
              Deliverables Checklist (Confirmed Mandatory Scope)
            </h3>
            <span className="text-[11px] text-[var(--muted)]">
              Checkboxes track delivery progress independently of client confirmation
            </span>
          </div>

          {checklistItems.length === 0 ? (
            <p className="rounded border border-dashed border-[var(--line)] p-3 text-xs text-[var(--muted)]">
              No confirmed mandatory deliverables yet. Resolve open questions or confirm verified items in Scope review.
            </p>
          ) : (
            <div className="space-y-1.5">
              {checklistItems.map((item) => {
                const checked = Boolean(revision.checklistDoneMap[item.id]);
                return (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-2 rounded-md border border-[var(--line-soft)] bg-[var(--paper)] px-3 py-2"
                  >
                    <label className="flex flex-1 cursor-pointer items-start gap-2.5 text-sm">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleChecklistItem(item.id)}
                        className="mt-0.5 h-4 w-4 cursor-pointer accent-[var(--deep)]"
                      />
                      <span className={checked ? "text-[var(--muted)] line-through" : "text-[var(--ink)]"}>
                        {item.statement}
                        {item.provenance === "client_clarification" && (
                          <em className="ml-1.5 text-xs text-[var(--mint-ink)]">(client clarification)</em>
                        )}
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() => onSelectClaim(item.id)}
                      className="no-print pressable shrink-0 cursor-pointer text-[11px] font-medium text-[var(--green)] underline underline-offset-2"
                    >
                      Source
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Responsibility Tracker: Developer vs Client */}
        <div className="grid grid-cols-1 gap-3 border-t border-[var(--line-soft)] pt-4 sm:grid-cols-2">
          <div className="rounded-md border border-[var(--line-soft)] bg-[var(--paper)] p-3.5">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--deep)]">
              <Wrench className="h-3.5 w-3.5 text-[var(--green)]" aria-hidden="true" />
              Builder Responsibilities ({brief.builderResponsibilities.length})
            </div>
            {brief.builderResponsibilities.length === 0 ? (
              <p className="m-0 text-xs text-[var(--muted)]">To be confirmed</p>
            ) : (
              <ul className="m-0 list-disc space-y-1 pl-4 text-xs text-[var(--ink)]">
                {brief.builderResponsibilities.map((r) => (
                  <li key={r.id}>{r.statement}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-md border border-[var(--line-soft)] bg-[var(--paper)] p-3.5">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--deep)]">
              <UserCheck className="h-3.5 w-3.5 text-[var(--amber-ink)]" aria-hidden="true" />
              Client Responsibilities ({brief.clientResponsibilities.length})
            </div>
            {brief.clientResponsibilities.length === 0 ? (
              <p className="m-0 text-xs text-[var(--amber-ink)]">
                To be confirmed (e.g., copy, photos, brand assets, final approvals)
              </p>
            ) : (
              <ul className="m-0 list-disc space-y-1 pl-4 text-xs text-[var(--ink)]">
                {brief.clientResponsibilities.map((r) => (
                  <li key={r.id}>{r.statement}</li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Explicit Exclusions */}
        {brief.explicitExclusions.length > 0 && (
          <div className="rounded-md border border-[var(--line)] bg-[var(--stone)] p-3.5">
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--deep)]">
              <Ban className="h-3.5 w-3.5 text-[var(--danger-ink)]" aria-hidden="true" />
              Explicit Launch Exclusions (Out of Scope)
            </div>
            <ul className="m-0 list-disc space-y-1 pl-4 text-xs text-[var(--ink)]">
              {brief.explicitExclusions.map((ex) => (
                <li key={ex.id}>{ex.statement}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Optional / Conditional */}
        {brief.optionalOrConditional.length > 0 && (
          <div className="rounded-md border border-[#d7c28a] bg-[var(--amber-bg)]/40 p-3.5">
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--amber-ink)]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Optional / Conditional Ideas (Not in Mandatory Launch Checklist)
            </div>
            <ul className="m-0 list-disc space-y-1 pl-4 text-xs text-[var(--ink)]">
              {brief.optionalOrConditional.map((opt) => (
                <li key={opt.id}>
                  <strong>{opt.modality === "conditional" ? "Conditional:" : "Optional:"}</strong> {opt.statement}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Builder-proposed decisions (strictly separated from client commitments) */}
        {brief.userDecisions.length > 0 && (
          <div className="rounded-md border border-[var(--line)] bg-[var(--neutral-bg)]/60 p-3.5">
            <div className="mb-1.5 text-xs font-bold uppercase tracking-wider text-[var(--neutral-ink)]">
              Proposed by You (Awaiting Client Confirmation)
            </div>
            <ul className="m-0 list-disc space-y-1 pl-4 text-xs text-[var(--ink)]">
              {brief.userDecisions.map((u) => (
                <li key={u.id}>{u.statement}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Acceptance Criteria */}
        <div className="border-t border-[var(--line-soft)] pt-4">
          <h3 className="font-editorial m-0 mb-1.5 text-base text-[var(--deep)]">Acceptance Criteria</h3>
          {brief.acceptanceCriteria.length === 0 ? (
            <p className="m-0 text-xs text-[var(--muted)]">To be confirmed</p>
          ) : (
            <ul className="m-0 list-disc space-y-1 pl-4 text-xs text-[var(--ink)]">
              {brief.acceptanceCriteria.map((a) => (
                <li key={a.id}>{a.statement}</li>
              ))}
            </ul>
          )}
        </div>

        {/* User-authored freeform notes */}
        <div className="border-t border-[var(--line-soft)] pt-4">
          <label htmlFor="brief-notes-input" className="kicker mb-1 block">
            Additional User-Authored Notes (Included in Copy / Export)
          </label>
          <textarea
            id="brief-notes-input"
            rows={3}
            value={revision.freeformNotes}
            onChange={(e) => onUpdateNotes(e.target.value)}
            placeholder="Add assumptions to verify, payment milestones, or handoff notes..."
            className="w-full rounded-md border border-[var(--line-soft)] bg-[var(--paper)] p-2.5 text-sm text-[var(--ink)]"
          />
        </div>
      </div>
    </div>
  );
}
