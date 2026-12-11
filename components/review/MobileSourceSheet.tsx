"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { SourcePane } from "@/components/review/SourcePane";
import type { EvidenceSpan, RequirementClaim, SourceRecord } from "@/lib/schemas/briefready";

interface MobileSourceSheetProps {
  open: boolean;
  sources: SourceRecord[];
  activeClaim: RequirementClaim | null;
  activeEvidence: EvidenceSpan | null;
  onClose: () => void;
  onSelectOccurrence?: (evidenceId: string, start: number, end: number) => void;
}

export function MobileSourceSheet({
  open,
  sources,
  activeClaim,
  activeEvidence,
  onClose,
  onSelectOccurrence,
}: MobileSourceSheetProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-modal="true"
      aria-labelledby={titleId}
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = "";
        onClose();
      }}
      className="mobile-sheet overflow-hidden"
    >
      <div className="flex max-h-[85dvh] flex-col">
        <div className="flex items-center justify-between border-b border-[var(--mist-soft)] bg-[var(--surface)] px-5 py-3.5">
          <h1 id={titleId} className="m-0 text-base font-semibold text-[var(--ink)]">
            Original message
          </h1>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close original message"
            className="pressable inline-flex min-h-9 min-w-9 cursor-pointer items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface-subtle)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto bg-[var(--canvas)] p-4">
          {open && (
            <SourcePane
              sources={sources}
              activeClaim={activeClaim}
              activeEvidence={activeEvidence}
              onSelectOccurrence={onSelectOccurrence}
            />
          )}
        </div>
      </div>
    </dialog>
  );
}
