"use client";

import { ShieldAlert, ShieldCheck, X, Eraser } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { buildRedaction, detectSensitiveSpans, type RedactionResult } from "@/lib/privacy/redactor";
import type { RedactionSegment } from "@/lib/schemas/briefready";

interface PrivacyShieldDialogProps {
  open: boolean;
  originalText: string;
  onCancel: () => void;
  onApprove: (payload: {
    originalText: string;
    redactedText: string;
    segments: RedactionSegment[];
  }) => void;
  onManualReview: () => void;
}

/**
 * Native <dialog> modal (modern-web-guidance/dialog):
 * - Opened via showModal() so browser handles inert background, Esc, and focus return.
 * - Keeps original text and restoration map strictly on device.
 * - Lets users inspect auto-detected redactions, add manual redactions, or edit the payload before transmission.
 */
export function PrivacyShieldDialog({
  open,
  originalText,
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

  const autoSpans = detectSensitiveSpans(originalText);
  const activeResult: RedactionResult = buildRedaction(originalText, [
    ...autoSpans.map((s) => ({ kind: s.kind, start: s.start, end: s.end })),
    ...customSpans,
  ]);
  const previewText = editedPreview ?? activeResult.redactedText;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      setCustomSpans([]);
      setEditedPreview(null);
      setManualTerm("");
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
    setCustomSpans(nextSpans);
    setEditedPreview(null);
    setManualTerm("");
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={handleClose}
      className="w-[min(42rem,94vw)] max-h-[90dvh] overflow-hidden"
    >
      <div className="flex max-h-[90dvh] flex-col">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--line-soft)] bg-[var(--stone)] px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 rounded-md bg-[var(--mint)] p-2 text-[var(--mint-ink)]">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 id={titleId} className="font-editorial m-0 text-xl text-[var(--deep)]">
                Privacy Shield — Approve AI Payload
              </h1>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Your original message stays on this device. Review and edit the exact text sent to Google Gemini.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Close Privacy Shield"
            className="pressable inline-flex min-h-8 min-w-8 cursor-pointer items-center justify-center rounded-md text-[var(--muted)] hover:bg-[var(--paper)] hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="flex items-start gap-2.5 rounded-md border border-[#d7c28a] bg-[var(--amber-bg)]/70 px-3.5 py-2.5 text-xs text-[var(--amber-ink)]">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p className="m-0">
              <strong>Free-tier AI notice:</strong> Do not send confidential client secrets or real personal data.
              Unpaid Gemini API traffic may be reviewed to improve Google services. Automatic redaction helps mask
              common patterns but cannot guarantee complete anonymity.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[var(--deep)]">
              {activeResult.segments.length > 0
                ? `${activeResult.segments.length} sensitive item${activeResult.segments.length === 1 ? "" : "s"} masked locally`
                : "No emails, phones, or API keys auto-detected"}
            </span>
            {activeResult.segments.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {activeResult.segments.map((seg) => (
                  <span
                    key={seg.id}
                    className="rounded bg-[var(--mint)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--mint-ink)]"
                  >
                    {seg.placeholder}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <label htmlFor="manual-redact-input" className="visually-hidden">
              Word or client name to mask manually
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
              placeholder="Mask an extra client name, company, or number..."
              className="min-h-9 flex-1 rounded-md border border-[var(--line)] bg-[var(--paper)] px-3 text-sm text-[var(--ink)]"
            />
            <button
              type="button"
              onClick={handleAddManualRedaction}
              className="pressable inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-[var(--line)] bg-[var(--stone)] px-3 text-xs font-semibold text-[var(--deep)] hover:bg-[#e7ece4]"
            >
              <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
              Mask phrase
            </button>
          </div>

          <div>
            <label
              htmlFor="approved-payload-preview"
              className="mb-1.5 block text-xs font-semibold text-[var(--deep)]"
            >
              Exact text to transmit to Gemini (editable before sending)
            </label>
            <textarea
              id="approved-payload-preview"
              rows={6}
              value={previewText}
              onChange={(e) => setEditedPreview(e.target.value)}
              className="w-full rounded-md border border-[var(--line)] bg-[var(--paper-elevated)] p-3 font-mono text-xs leading-relaxed text-[var(--ink)]"
            />
            {editedPreview !== null && (
              <p className="mt-1 text-[11px] text-[var(--muted)]">
                Custom preview edit active — citations will reference the edited text directly.
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line-soft)] bg-[var(--stone)] px-5 py-3.5">
          <button
            type="button"
            onClick={() => {
              dialogRef.current?.close();
              onManualReview();
            }}
            className="pressable inline-flex min-h-9 cursor-pointer items-center rounded-md px-3 text-xs font-medium text-[var(--muted)] underline underline-offset-2 hover:text-[var(--ink)]"
          >
            Skip AI — review locally (manual mode)
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="pressable inline-flex min-h-9 cursor-pointer items-center rounded-md border border-[var(--line)] bg-[var(--paper)] px-3.5 text-sm font-medium text-[var(--ink)] hover:bg-[var(--stone)]"
            >
              Cancel
            </button>
            <button
              type="button"
              autoFocus
              disabled={previewText.trim().length === 0}
              onClick={() => {
                const isCustom = editedPreview !== null;
                onApprove({
                  originalText,
                  redactedText: previewText,
                  segments: isCustom ? [] : activeResult.segments,
                });
              }}
              className="pressable inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-md bg-[var(--deep)] px-4 text-sm font-semibold text-white hover:bg-[#195342] disabled:opacity-50"
            >
              Approve &amp; Analyze
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
