"use client";

import { Check, Copy, AlertCircle } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { cn } from "@/lib/utils";

let lastAnnouncement = "";

function legacyCopy(text: string): boolean {
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = Object.assign(document.createElement("textarea"), { value: text });
  field.setAttribute("readonly", "");
  field.style.cssText = "position:fixed;inset-block-start:0;opacity:0";
  document.body.append(field);
  try {
    field.focus({ preventScroll: true });
    field.select();
    field.setSelectionRange(0, text.length);
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    field.remove();
    previousFocus?.focus?.({ preventScroll: true });
  }
}

interface CopyButtonProps {
  getText: () => string;
  label: string;
  ariaLabel?: string;
  variant?: "primary" | "secondary" | "ghost";
  size?: "sm" | "md";
  className?: string;
  onCopyFailed?: (text: string) => void;
}

export function CopyButton({
  getText,
  label,
  ariaLabel,
  variant = "secondary",
  size = "md",
  className,
  onCopyFailed,
}: CopyButtonProps) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const [liveText, setLiveText] = useState("");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const report = useCallback((ok: boolean) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setStatus(ok ? "copied" : "failed");

    let msg = ok ? "Copied" : "Copy failed";
    if (msg === lastAnnouncement) msg += "\u00A0";
    lastAnnouncement = msg;
    setLiveText("");
    requestAnimationFrame(() => setLiveText(msg));

    timerRef.current = setTimeout(() => {
      setStatus("idle");
      setLiveText("");
    }, 2200);
  }, []);

  const handleClick = async () => {
    const text = getText();
    if (!text) return;

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        report(true);
        return;
      }
      throw new Error("Clipboard API unavailable");
    } catch {
      if (legacyCopy(text)) {
        report(true);
      } else {
        report(false);
        onCopyFailed?.(text);
      }
    }
  };

  const variantClass =
    variant === "primary"
      ? "bg-[var(--forest)] text-white hover:bg-[#195342] border border-transparent shadow-xs"
      : variant === "ghost"
        ? "bg-transparent text-[var(--ink)] hover:bg-[var(--surface-subtle)] border border-transparent"
        : "bg-[var(--surface)] text-[var(--ink)] border border-[var(--mist)] hover:bg-[var(--surface-subtle)]";

  const sizeClass =
    size === "sm"
      ? "min-h-8 min-w-8 px-3 py-1.5 text-xs gap-1.5"
      : "min-h-9 min-w-9 px-3.5 py-1.5 text-sm gap-2";

  return (
    <span className="relative inline-flex items-center">
      <button
        type="button"
        onClick={handleClick}
        aria-label={ariaLabel}
        data-copied={status === "copied" ? "" : undefined}
        data-failed={status === "failed" ? "" : undefined}
        className={cn(
          "pressable inline-flex cursor-pointer items-center justify-center rounded-lg font-medium whitespace-nowrap",
          variantClass,
          sizeClass,
          className
        )}
      >
        {status === "copied" ? (
          <Check className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" aria-hidden="true" />
        ) : status === "failed" ? (
          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[var(--danger)]" aria-hidden="true" />
        ) : (
          <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        )}
        <span>{status === "copied" ? "Copied" : status === "failed" ? "Copy failed" : label}</span>
      </button>

      <span
        role="status"
        className={cn(
          "pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 rounded-md bg-[var(--forest)] px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-white shadow transition-opacity duration-150",
          liveText ? "opacity-100" : "opacity-0"
        )}
      >
        {liveText}
      </span>
    </span>
  );
}
