import type { Metadata } from "next";
import Link from "next/link";
import { Laptop, CloudUpload, Trash2, ShieldAlert } from "lucide-react";

export const metadata: Metadata = {
  title: "Privacy & Data Control | BriefReady",
  description:
    "Plain-language overview of what stays on your device, what is sent to the AI provider, and how to delete your saved drafts.",
};

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-2">
        <span className="inline-flex items-center rounded-full border border-[var(--mist)] bg-[var(--surface)] px-3 py-1 text-xs font-medium text-[var(--emerald)]">
          Privacy &amp; data control
        </span>
        <h1 className="font-display m-0 text-3xl font-semibold text-[var(--forest)] sm:text-4xl">
          How your project data is handled
        </h1>
        <p className="text-sm text-[var(--muted)]">
          BriefReady is designed so you can review client requests without creating an account or storing client emails
          in a cloud database.
        </p>
      </div>

      {/* Prominent free-tier restriction notice */}
      <div className="flex items-start gap-3 rounded-2xl border border-[#ebd3a7] bg-[var(--amber-bg)] p-4 text-xs leading-relaxed text-[var(--amber-ink)]">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <p className="m-0">
          <strong>Important notice for unpaid AI service use:</strong> Google&apos;s unpaid Gemini API terms prohibit
          knowingly submitting confidential, sensitive, or personal information, and submitted text may be reviewed to
          improve Google services. Google&apos;s terms also apply age (18+) and regional eligibility restrictions
          (including EEA, Switzerland, and UK rules requiring paid services). Use synthetic or anonymised examples with
          AI review, or choose <strong>Review manually without AI</strong> so no message text leaves your browser.
        </p>
      </div>

      <div className="space-y-4">
        <section className="card-surface p-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--success-bg)] text-[var(--success-ink)]">
              <Laptop className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2 className="m-0 text-base font-semibold text-[var(--ink)]">1. What stays on your device</h2>
          </div>
          <ul className="mt-3 mb-0 list-disc space-y-1.5 pl-5 text-sm text-[var(--muted)]">
            <li>Your browser keeps the source copy and masking map. Gemini receives the wording visible in the approved preview. If you leave a message unmasked, the preview can contain the entire original message.</li>
            <li>No user account, login, or cloud database is required to review, edit, or copy briefs.</li>
            <li>
              If you choose <strong>Review manually without AI</strong>, zero text is transmitted to any external AI
              service once the page is loaded (note: initial page load still requires reaching the hosted web app; this
              is manual review without external AI rather than an installable offline PWA).
            </li>
          </ul>
        </section>

        <section className="card-surface p-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--surface-subtle)] text-[var(--forest)]">
              <CloudUpload className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2 className="m-0 text-base font-semibold text-[var(--ink)]">2. What is sent to the AI provider</h2>
          </div>
          <ul className="mt-3 mb-0 list-disc space-y-1.5 pl-5 text-sm text-[var(--muted)]">
            <li>
              Before <strong>any</strong> AI call runs — both initial request analysis and follow-up clarification or
              scope checks — BriefReady shows an editable privacy preview where emails, phone numbers, API keys, and
              phrases you select are masked locally.
            </li>
            <li>
              Only the text you explicitly approve is forwarded through our server route to Google Gemini to extract
              requirements and verify whether the wording supports each claim. Follow-up checks also show earlier claims and open questions. Uncheck the context option to omit them.
            </li>
            <li>Our server routes do not log client message bodies and discard the payload after responding.</li>
          </ul>
        </section>

        <section className="card-surface p-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--danger-bg)] text-[var(--danger-ink)]">
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2 className="m-0 text-base font-semibold text-[var(--ink)]">
              3. How to manage or delete your information
            </h2>
          </div>
          <ul className="mt-3 mb-0 list-disc space-y-1.5 pl-5 text-sm text-[var(--muted)]">
            <li>By default, your workspace lives only in memory and disappears when you close or reload the tab.</li>
            <li>
              Saving drafts locally is strictly opt-in (when you click <strong>Save draft</strong>). Saved projects
              use IndexedDB when available. If storage is blocked, they stay in the current tab until you close or reload it. Private windows may also discard stored drafts when closed.
            </li>
            <li>
              Open <strong>My projects</strong> on the home screen at any time to delete individual drafts or click{" "}
              <strong>Clear all</strong> to wipe all locally saved data immediately.
            </li>
          </ul>
        </section>
      </div>

      {/* Progressive disclosure: Architecture & engineering details */}
      <details className="card-surface p-5 text-xs leading-relaxed text-[var(--muted)]">
        <summary className="cursor-pointer text-sm font-semibold text-[var(--ink)]">
          Technical architecture &amp; known limitations
        </summary>
        <div className="mt-3 space-y-2.5">
          <p className="m-0">
            <strong>Requirement Compiler Pipeline:</strong> Built with Next.js App Router, strict TypeScript, and Zod v4.
            Server-only routes call <code>gemini-3.5-flash-lite</code> (with <code>gemini-3.1-flash-lite</code>{" "}
            fallback) using JSON Schema structured outputs, then run deterministic <strong>EvidenceLock</strong> checks
            (exact server-computed UTF-16 character offsets, bound comparators, currency/numeric checks, unstated vendor
            guards, exclusion/optionality preservation) followed by one batched semantic verification pass using{" "}
            <code>gemini-decision-1</code> (0 output tokens).
          </p>
          <p className="m-0">
            <strong>ScopeGap Intelligence &amp; Clarification Loop:</strong> Modular domain profiles suppress irrelevant
            questions (e.g., hosting for a logo commission, physical shipping for digital-only goods) and rank remaining
            decisions by conflicts, estimate blockers, and scope impact. Follow-up replies are evaluated separately with
            clear author attribution and Undo/Redo history.
          </p>
          <p className="m-0">
            <strong>Known limitations:</strong> Internal automated verification (exact UTF-16 span matching +
            deterministic checks + <code>gemini-decision-1</code>) is decision-support, not independent ground-truth
            validation or legal contract review. Rate limiting currently uses per-instance serverless memory (6
            requests/minute per client, 4 concurrent operations per instance) rather than a global distributed store,
            keeping infrastructure at ₹0 while provider quotas act as the global ceiling. Cross-source multi-reply
            conflict resolution, dependency-aware ranking, and a frozen 100-case held-out benchmark are scheduled for
            Round 3.
          </p>
        </div>
      </details>

      <div>
        <Link
          href="/"
          className="pressable inline-flex min-h-9 items-center rounded-xl bg-[var(--forest)] px-4 text-sm font-semibold text-white no-underline hover:bg-[#195342]"
        >
          Open Workspace
        </Link>
      </div>
    </div>
  );
}
