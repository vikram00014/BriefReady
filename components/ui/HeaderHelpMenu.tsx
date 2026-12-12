"use client";

import { ChevronDown, HelpCircle, ShieldCheck, BarChart3 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

export function HeaderHelpMenu() {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
        className="pressable inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
      >
        <HelpCircle className="h-4 w-4" aria-hidden="true" />
        <span>Help</span>
        <ChevronDown
          className={`h-3.5 w-3.5 transition-transform duration-150 ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-1.5 w-60 rounded-xl border border-[var(--mist)] bg-[var(--surface)] p-1.5 shadow-lg"
        >
          <Link
            href="/about" target="_blank" rel="noopener noreferrer" prefetch={false}
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-start gap-2.5 rounded-lg px-3 py-2.5 text-left no-underline hover:bg-[var(--surface-subtle)]"
          >
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--emerald)]" aria-hidden="true" />
            <span>
              <span className="block text-sm font-medium text-[var(--ink)]">Privacy &amp; data control</span>
              <span className="block text-xs text-[var(--muted)]">What stays on your device</span>
            </span>
          </Link>
          <Link
            href="/evaluation" target="_blank" rel="noopener noreferrer" prefetch={false}
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-start gap-2.5 rounded-lg px-3 py-2.5 text-left no-underline hover:bg-[var(--surface-subtle)]"
          >
            <BarChart3 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--emerald)]" aria-hidden="true" />
            <span>
              <span className="block text-sm font-medium text-[var(--ink)]">Reliability &amp; testing</span>
              <span className="block text-xs text-[var(--muted)]">Initial test results &amp; method</span>
            </span>
          </Link>
        </div>
      )}
    </div>
  );
}
