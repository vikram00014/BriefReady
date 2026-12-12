"use client";

import { ShieldAlert, ShieldCheck, X, Eraser } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { buildRedaction, detectSensitiveSpans, type RedactionResult } from "@/lib/privacy/redactor";
import type { ClarifyRequest, RedactionSegment } from "@/lib/schemas/briefready";

interface PrivacyShieldDialogProps {
  open: boolean;
  originalText: string;
  title?: string;
  manualLabel?: string;
  showManualButton?: boolean;
  contextPreview?: Pick<ClarifyRequest, "existingClaims" | "openIssues">;
  onCancel: () => void;
  onApprove: (payload: {
    originalText: string;
    redactedText: string;
    segments: RedactionSegment[];
    includeContext: boolean;
    context?: PrivacyShieldDialogProps["contextPreview"];
  }) => void;
  onManualReview?: () => void;
}

export function PrivacyShieldDialog(props: PrivacyShieldDialogProps) {
  return props.open ? <PrivacyReview key={props.originalText} {...props} /> : null;
}

function PrivacyReview({
  open,
  originalText,
  title = "Check what you’re sharing",
  manualLabel = "Review manually without AI",
  showManualButton = true,
  contextPreview,
  onCancel,
  onApprove,
  onManualReview,
}: PrivacyShieldDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [customSpans, setCustomSpans] = useState<
    Array<{ kind: RedactionSegment["kind"]; start: number; end: number }>
  >([]);
  const [editedPreview, setEditedPreview] = useState<string | null>(null);
  const [manualTerm, setManualTerm] = useState("");
  const [includeContext, setIncludeContext] = useState(true);

  const [hiddenTerms, setHiddenTerms] = useState<string[]>([]);
  const mask = (text: string) => hiddenTerms.reduce((value, term) => value.replaceAll(term, "[HIDDEN]"), text);
  const context = contextPreview && {
    existingClaims: contextPreview.existingClaims.map(item => ({ ...item, statement: mask(item.statement) })),
    openIssues: contextPreview.openIssues.map(issue => ({
      ...issue, title: mask(issue.title), question: mask(issue.question), category: mask(issue.category)
    })),
  };
  const autoSpans = detectSensitiveSpans(originalText);
  const activeResult: RedactionResult = buildRedaction(originalText, [
    ...autoSpans.map((s) => ({ kind: s.kind, start: s.start, end: s.end })),
    ...customSpans,
  ]);
  const previewText = editedPreview ?? activeResult.redactedText;
  const editedSensitive = editedPreview !== null && (detectSensitiveSpans(previewText).length > 0 ||
    hiddenTerms.some(term => previewText.includes(term)) || activeResult.segments.some(segment => previewText.includes(segment.originalValue)));

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, originalText]);

  const handleClose = () => {
    const dialog = dialogRef.current;
    if (dialog) dialog.returnValue = "";
    onCancel();
  };

  const handleAddManualRedaction = () => {
    const term = manualTerm.trim();
    if (!term) return;
    const nextSpans = [...customSpans];
    let idx = originalText.indexOf(term);
    while (idx !== -1) {
      nextSpans.push({ kind: "manual", start: idx, end: idx + term.length });
      idx = originalText.indexOf(term, idx + term.length);
    }
    setHiddenTerms(terms => [...terms, term]);
    setCustomSpans(nextSpans);
    setEditedPreview(previous => previous === null ? null : previous.replaceAll(term, "[HIDDEN]"));
    setManualTerm("");
  };

  return (
    <dialog
      ref={dialogRef}
      aria-modal="true"
      aria-labelledby={titleId}
      onClose={handleClose}
      className="w-[min(40rem,94vw)] max-h-[90dvh] overflow-hidden"
    >
      <div className="flex max-h-[90dvh] flex-col">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--mist-soft)] bg-[var(--surface)] px-6 py-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 rounded-lg bg-[var(--success-bg)] p-2 text-[var(--success-ink)]">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 id={titleId} className="heading-tight m-0 text-lg font-semibold text-[var(--ink)]">
                {title}
              </h1>
              <p className="mt-0.5 text-xs text-[var(--muted)]">
                Check the text below. Gemini receives the approved wording, including any details left visible.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Close privacy review"
            className="pressable inline-flex min-h-8 min-w-8 cursor-pointer items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto bg-[var(--canvas)] px-6 py-4">
          <div className="flex items-start gap-2.5 rounded-xl border border-[#ebd3a7] bg-[var(--amber-bg)] px-3.5 py-2.5 text-xs text-[var(--amber-ink)]">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p className="m-0">
              <strong>Use sample or non-sensitive text only.</strong> Never send confidential information, passwords or personal details.
              Google may use inputs and outputs to improve its services, including human review.
              This unpaid Gemini demo is for professional users aged 18+ in eligible regions outside the EEA, UK and Switzerland.
              Automatic masking catches common patterns but cannot guarantee full anonymity.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[var(--ink)]">
              {activeResult.segments.length > 0
                ? `${activeResult.segments.length} contact or secret item${activeResult.segments.length === 1 ? "" : "s"} automatically masked`
                : "No common contact details or keys detected in this message"}
            </span>
            {activeResult.segments.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {activeResult.segments.map((seg) => (
                  <span
                    key={seg.id}
                    className="rounded-md bg-[var(--success-bg)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--success-ink)]"
                  >
                    {seg.placeholder}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <label htmlFor="manual-redact-input" className="visually-hidden">
              Word or client name to hide manually
            </label>
            <input
              id="manual-redact-input"
              type="text"
              value={manualTerm}
              onChange={(e) => setManualTerm(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddManualRedaction();
                }
              }}
              placeholder="Hide a client name, company, or number..."
              className="min-h-9 min-w-0 flex-1 rounded-lg border border-[var(--mist)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)]"
            />
            <button
              type="button"
              onClick={handleAddManualRedaction}
              className="pressable inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[var(--mist)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
            >
              <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
              Hide phrase
            </button>
          </div>

          <div>
            <label
              htmlFor="approved-payload-preview"
              className="mb-1.5 block text-xs font-medium text-[var(--ink)]"
            >
              Message to Gemini · edit or remove details
            </label>
            <textarea
              id="approved-payload-preview"
              rows={5}
              value={previewText}
              onChange={(e) => setEditedPreview(e.target.value)}
              className="w-full rounded-xl border border-[var(--mist)] bg-[var(--surface)] p-3 text-sm leading-relaxed text-[var(--ink)]"
            />
          </div>
          {editedSensitive && <p role="status">Remove sensitive details from the edited text to continue.</p>}
          {context && (
            <div className="space-y-2 rounded-xl border border-[var(--mist)] bg-[var(--surface)] p-3 text-sm">
              <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-1 accent-[var(--forest)]" checked={includeContext} onChange={e => setIncludeContext(e.target.checked)} />
                <span>Include {context.existingClaims.length} earlier {context.existingClaims.length === 1 ? "requirement" : "requirements"} and {context.openIssues.length} open {context.openIssues.length === 1 ? "question" : "questions"}</span>
              </label>
              {includeContext ? (
                <details>
                  <summary className="cursor-pointer font-medium text-[var(--forest)]">Review what will be sent</summary>
                  <p className="my-2 text-xs">Gemini also receives the project type, author, question selection and reference IDs to match the reply.</p>
                  <h2 className="text-sm font-semibold">Earlier requirements</h2>
                  <ul className="divide-y divide-[var(--mist-soft)]">
                    {context.existingClaims.map(item => <li key={item.id} className="py-2">
                      <span className="whitespace-pre-wrap">{item.statement}</span>
                      <small className="block text-[var(--muted)]">{[item.status, item.modality, item.actor, item.type].join(" · ").replaceAll("_", " ")}</small>
                    </li>)}
                  </ul>
                  <h2 className="mt-3 text-sm font-semibold">Open questions</h2>
                  <ul className="divide-y divide-[var(--mist-soft)]">
                    {context.openIssues.map(issue => <li key={issue.id} className="py-2">
                      <strong>{issue.title}</strong>
                      <span className="block whitespace-pre-wrap">{issue.question}</span>
                      <small className="text-[var(--muted)]">{issue.kind.replaceAll("_", " ")} · {issue.category.replaceAll("_", " ")}</small>
                    </li>)}
                  </ul>
                </details>
              ) : <p className="text-xs">Without earlier details, this check can’t resolve questions or compare changes to the agreed work.</p>}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--mist-soft)] bg-[var(--surface)] px-6 py-3.5">
          {showManualButton && onManualReview ? (
            <button
              type="button"
              onClick={() => {
                dialogRef.current?.close();
                onManualReview();
              }}
              className="pressable inline-flex min-h-9 cursor-pointer items-center rounded-lg px-2 text-xs font-medium text-[var(--muted)] hover:text-[var(--ink)]"
            >
              {manualLabel}
            </button>
          ) : (
            <span />
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="pressable inline-flex min-h-9 cursor-pointer items-center rounded-lg border border-[var(--mist)] bg-[var(--surface)] px-3.5 text-sm font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={editedSensitive || previewText.trim().length === 0}
              onClick={() => {
                const isCustom = editedPreview !== null;
                onApprove({
                  originalText,
                  redactedText: previewText,
                  segments: isCustom ? [] : activeResult.segments,
                  includeContext,
                  context: includeContext ? context : undefined,
                });
              }}
              className="pressable inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg bg-[var(--forest)] px-4 text-sm font-semibold text-white shadow-xs hover:bg-[#195342] disabled:opacity-50"
            >
              Send to Gemini
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
