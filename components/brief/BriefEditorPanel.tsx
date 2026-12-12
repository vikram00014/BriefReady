"use client";

import { Download, Printer, UserCheck, Wrench, Ban, Sparkles, Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { CopyButton } from "@/components/ui/CopyButton";
import { isConfirmed, composeBrief, exportBriefToMarkdown } from "@/lib/analysis/composer";
import type { ProjectRevision } from "@/lib/schemas/briefready";

interface BriefEditorPanelProps {
  revision: ProjectRevision;
  onSaveTerm: (type: "timeline" | "budget", text: string, id?: string) => void;
  onUpdateTitle: (title: string) => void;
  onUpdateSummary: (summary: string) => void;
  onUpdateNotes: (notes: string) => void;
  onToggleChecklistItem: (claimId: string) => void;
  onSelectClaim: (claimId: string) => void;
  onCopyFailed?: (text: string) => void;
}

export function BriefEditorPanel({
  revision,
  onSaveTerm,
  onUpdateTitle,
  onUpdateSummary,
  onUpdateNotes,
  onToggleChecklistItem,
  onSelectClaim,
  onCopyFailed,
}: BriefEditorPanelProps) {
  const [showExportPreview, setShowExportPreview] = useState(false);
  const brief = composeBrief(revision);
  const checklistItems = [...brief.confirmedDeliverables, ...brief.confirmedFunctionality];

  const additionalTasks = brief.builderResponsibilities.filter(task => !checklistItems.includes(task));
  const handleDownloadMarkdown = () => {
    const md = exportBriefToMarkdown(revision);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const slug = (revision.projectTitle || "project-brief")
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
    <div className="space-y-4">
      {/* Clean handoff toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--mist)] bg-[var(--surface)] px-4 py-3">
        <p className="m-0 text-xs text-[var(--muted)]">
          Built directly from your confirmed scope. Open details stay marked <strong className="text-[var(--ink)]">To be confirmed</strong>.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowExportPreview((v) => !v)}
            className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--mist)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
          >
            {showExportPreview ? (
              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {showExportPreview ? "Back to editor" : "Preview export"}
          </button>

          <CopyButton
            variant="primary"
            size="sm"
            label="Copy brief"
            getText={() => exportBriefToMarkdown(revision)}
            onCopyFailed={onCopyFailed}
          />
          <button
            type="button"
            onClick={handleDownloadMarkdown}
            className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--mist)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Download brief
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--mist)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            Print/PDF
          </button>
        </div>
      </div>

      {/* Exact export preview mode */}
      {showExportPreview && (
        <div className="no-print card-surface p-5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--muted)]">
              Exact Markdown text copied to clipboard
            </span>
          </div>
          <pre className="m-0 max-h-[65dvh] overflow-auto whitespace-pre-wrap rounded-xl bg-[var(--surface-subtle)] p-4 font-mono text-xs leading-relaxed text-[var(--ink)]">
            {exportBriefToMarkdown(revision)}
          </pre>
        </div>
      )}
        <div className={`card-surface space-y-5 p-4 sm:p-6 ${showExportPreview ? "hidden print:block" : ""}`}>
          <div>
            <label htmlFor="brief-title-input" className="no-print mb-1 block text-xs font-medium text-[var(--muted)]">
              Editable Project Title
            </label>
            <input
              id="brief-title-input"
              type="text"
              value={revision.projectTitle}
              onChange={(e) => onUpdateTitle(e.target.value)}
              className="no-print heading-tight w-full rounded-lg border border-transparent bg-transparent px-1 py-0.5 text-2xl font-semibold text-[var(--ink)] hover:border-[var(--mist-soft)] focus:border-[var(--mist)] focus:bg-[var(--canvas)]"
            />
            <h1 className="hidden text-2xl font-semibold text-[var(--ink)] print:block">
              {brief.title}
            </h1>
          </div>

          <div>
            <label htmlFor="brief-overview-input" className="no-print mb-1 block text-xs font-medium text-[var(--muted)]">
              Project overview
            </label>
            <h3 className="hidden text-sm font-semibold text-[var(--ink)] print:mb-1 print:block">Overview</h3>
            <textarea
              id="brief-overview-input"
              rows={2}
              value={brief.overview}
              onChange={(e) => onUpdateSummary(e.target.value)}
              className="no-print w-full rounded-xl border border-[var(--mist-soft)] bg-[var(--canvas)] p-3 text-sm text-[var(--ink)]"
            />
            <p className="hidden whitespace-pre-wrap text-sm text-[var(--ink)] print:block">
              {brief.overview || "To be confirmed"}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 border-t border-[var(--mist-soft)] pt-4 sm:grid-cols-2">
            {(["timeline", "budget"] as const).map(type => {
              const items = revision.claims.filter(c => c.type === type && c.modality === "mandatory" && isConfirmed(c));
              const label = type === "timeline" ? "Timeline" : "Budget";
              return <section key={type} className="rounded-xl bg-[var(--surface-subtle)] p-3.5">
                <h3 className="text-sm font-semibold">{label}</h3>
                {(items.length ? items : [undefined]).map(item => (
                  <div key={item ? item.id + ":" + item.revision : type}>
                    <p className="my-1 text-sm">{item?.statement ?? "To be confirmed"}</p>
                    <details className="no-print text-sm">
                      <summary className="cursor-pointer font-medium text-[var(--emerald)]">{item ? "Edit" : "Add"} {type}</summary>
                      <form className="mt-2 space-y-2" onSubmit={event => {
                        event.preventDefault();
                        const form = event.currentTarget;
                        const value = String(new FormData(form).get("term") ?? "").trim();
                        if (!value) return;
                        onSaveTerm(type, value, item?.id);
                        form.closest("details")?.removeAttribute("open");
                      }}>
                        <label>Enter only what the client confirmed. This saves a human-reviewed requirement. Questions stay open until you address them.
                          <textarea className="mt-2 w-full rounded-lg bg-white p-2" name="term" required maxLength={500} defaultValue={item?.statement}/>
                        </label>
                        <button className="cursor-pointer rounded-lg bg-[var(--forest)] px-3 py-2 text-white">Confirm {type}</button>
                      </form>
                    </details>
                  </div>
                ))}
              </section>;
            })}
          </div>

          {/* Deliverables Checklist */}
          <div className="border-t border-[var(--mist-soft)] pt-4">
            <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="m-0 text-sm font-semibold text-[var(--ink)]">
                Deliverables checklist
              </h3>
              <span className="no-print text-xs text-[var(--muted)]">
                Only confirmed mandatory scope enters this list
              </span>
            </div>

            {checklistItems.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--mist)] p-3.5 text-xs text-[var(--muted)]">
                To be confirmed
              </p>
            ) : (
              <div className="space-y-1.5">
                {checklistItems.map((item) => {
                  const checked = Boolean(revision.checklistDoneMap[item.id]);
                  return (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-2 rounded-xl border border-[var(--mist-soft)] bg-[var(--canvas)]/60 px-3.5 py-2.5"
                    >
                      <label className="flex flex-1 cursor-pointer items-start gap-2.5 text-sm">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => onToggleChecklistItem(item.id)}
                          className="mt-0.5 h-4 w-4 cursor-pointer accent-[var(--forest)]"
                        />
                        <span className={checked ? "text-[var(--muted)] line-through" : "text-[var(--ink)]"}>
                          {item.statement}
                          {item.actor === "shared" && " (shared)"}
                          {item.actor === "unspecified" && " (owner to be confirmed)"}
                          {item.actor === "builder" && " (freelancer)"}
                          {item.provenance === "client_clarification" && (
                            <em className="ml-1.5 text-xs text-[var(--success-ink)]">(client reply)</em>
                          )}
                        </span>
                      </label>
                      <button
                        type="button"
                        onClick={() => onSelectClaim(item.id)}
                        className="no-print pressable shrink-0 cursor-pointer text-xs font-medium text-[var(--emerald)] hover:underline"
                      >
                        Source
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Builder vs Client Responsibilities */}
          <div className="grid grid-cols-1 gap-3 border-t border-[var(--mist-soft)] pt-4 sm:grid-cols-2">
            <div className="rounded-xl border border-[var(--mist-soft)] bg-[var(--canvas)]/60 p-3.5">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[var(--ink)]">
                <Wrench className="h-3.5 w-3.5 text-[var(--emerald)]" aria-hidden="true" />
                Freelancer responsibilities
              </div>
              {additionalTasks.length === 0 ? (
                <p className="m-0 text-xs text-[var(--muted)]">{brief.builderResponsibilities.length ? "See assigned deliverables above." : "To be confirmed"}</p>
              ) : (
                <ul className="m-0 list-disc space-y-1 pl-4 text-xs text-[var(--ink)]">
                  {additionalTasks.map((r) => (
                    <li key={r.id}>{r.statement}</li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-[var(--mist-soft)] bg-[var(--canvas)]/60 p-3.5">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[var(--ink)]">
                <UserCheck className="h-3.5 w-3.5 text-[var(--amber)]" aria-hidden="true" />
                Client tasks and resources
              </div>
              {brief.clientResponsibilities.length === 0 ? (
                <p className="m-0 text-xs text-[var(--amber-ink)]">
                  To be confirmed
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

          {[
            {title: "Constraints and dependencies", lines: brief.confirmedConstraints.map(c => c.statement)},
            {title: "Third parties", lines: brief.thirdPartyResponsibilities.map(c => c.statement)},
            {title: "Questions for the client", lines: brief.openIssues.map(i => i.question)},
          ].map(({title, lines}) => lines.length > 0 && <section key={title}>
            <h3 className="mb-2 text-sm font-semibold">{title}</h3>
            <ul className="list-disc space-y-1 pl-4 text-sm">{lines.map((line, index) => <li key={index}>{line}</li>)}</ul>
          </section>)}
          {brief.explicitExclusions.length > 0 && (
            <div className="rounded-xl bg-[var(--surface-subtle)] p-3.5">
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--ink)]">
                <Ban className="h-3.5 w-3.5 text-[var(--danger)]" aria-hidden="true" />
                Out of scope for launch
              </div>
              <ul className="m-0 list-disc space-y-1 pl-4 text-xs text-[var(--ink)]">
                {brief.explicitExclusions.map((ex) => (
                  <li key={ex.id}>{ex.statement}</li>
                ))}
              </ul>
            </div>
          )}

          {brief.optionalOrConditional.length > 0 && (
            <div className="rounded-xl border border-[#ebd3a7] bg-[var(--amber-bg)]/45 p-3.5">
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--amber-ink)]">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Possible future / optional ideas (not in quote)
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

          {brief.userDecisions.length > 0 && (
            <div className="rounded-xl bg-[var(--neutral-bg)] p-3.5">
              <div className="mb-1.5 text-xs font-semibold text-[var(--neutral-ink)]">
                Your suggestions (awaiting client approval)
              </div>
              <ul className="m-0 list-disc space-y-1 pl-4 text-xs text-[var(--ink)]">
                {brief.userDecisions.map((u) => (
                  <li key={u.id}>{u.statement}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="border-t border-[var(--mist-soft)] pt-4">
            <h3 className="m-0 mb-1.5 text-sm font-semibold text-[var(--ink)]">Acceptance criteria</h3>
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

          <div className={revision.freeformNotes.trim() ? "border-t border-[var(--mist-soft)] pt-4" : "no-print"}>
            <label htmlFor="brief-notes-input" className="no-print mb-1 block text-xs font-medium text-[var(--muted)]">
              Additional notes (included when copying or exporting)
            </label>
            <textarea
              id="brief-notes-input"
              rows={3}
              value={revision.freeformNotes}
              onChange={(e) => onUpdateNotes(e.target.value)}
              placeholder="Add payment schedule, revision limits, or handover notes..."
              className="no-print w-full rounded-xl border border-[var(--mist-soft)] bg-[var(--canvas)] p-3 text-sm text-[var(--ink)]"
            />
            {revision.freeformNotes.trim() && (
              <div className="hidden print:block">
                <h3 className="m-0 mb-1 text-sm font-semibold text-[var(--ink)]">Additional notes</h3>
                <p className="m-0 whitespace-pre-wrap text-xs text-[var(--ink)]">{revision.freeformNotes}</p>
              </div>
            )}
          </div>
        </div>
    </div>
  );
}
