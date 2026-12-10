import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy & Method | BriefReady",
  description:
    "How BriefReady's EvidenceLock, Privacy Shield, and ScopeGap pipeline work, plus honest limitations and data handling.",
};

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-2">
        <div className="kicker">Responsible Design &amp; Architecture</div>
        <h1 className="font-editorial m-0 text-3xl text-[var(--deep)]">
          How BriefReady works — and what it refuses to assume
        </h1>
        <p className="text-sm text-[var(--muted)]">
          BriefReady is built as a hybrid AI requirement compiler rather than a free-form brief writer. Every confirmed
          requirement must survive both deterministic source checks and batched semantic verification.
        </p>
      </div>

      <section className="space-y-3 rounded-lg border border-[var(--line)] bg-[var(--paper-elevated)] p-5 text-sm">
        <h2 className="font-editorial m-0 text-xl text-[var(--deep)]">1. Three Core Pillars</h2>
        <ul className="m-0 list-disc space-y-2 pl-5 text-[var(--ink)]">
          <li>
            <strong>EvidenceLock:</strong> Locates exact UTF-16 character offsets server-side (never trusting LLM-invented
            offsets), enforces bound comparators (<em>up to</em>, <em>at least</em>, <em>around</em>), blocks unstated
            vendors (e.g., never turning &ldquo;online payments&rdquo; into &ldquo;Stripe&rdquo;), preserves exclusions
            and optional wording, and runs a single batched semantic check via <code>gemini-decision-1</code> (0 output
            tokens).
          </li>
          <li>
            <strong>ScopeGap Intelligence:</strong> Combines linguistic ambiguity guards (protecting proper-noun feature
            names like &ldquo;Fast Checkout&rdquo;) with modular domain profiles and negative-relevance suppression (no
            shipping prompts for digital-only stores; no hosting prompts for logo commissions).
          </li>
          <li>
            <strong>Clarification Loop &amp; Scope Guardian:</strong> Records client replies separately from builder
            decisions, previews scope changes before applying, flags follow-up scope creep with a polite reply draft, and
            supports full Undo without mutating the original client message.
          </li>
        </ul>
      </section>

      <section className="space-y-2 rounded-lg border border-[var(--line)] bg-[var(--stone)] p-5 text-sm">
        <h2 className="font-editorial m-0 text-xl text-[var(--deep)]">2. Privacy Shield &amp; Data Handling</h2>
        <ul className="m-0 list-disc space-y-1.5 pl-5 text-[var(--ink)]">
          <li>No user accounts or cloud database are required for the core workflow.</li>
          <li>
            Your original message and reversible redaction map remain strictly in your browser. Only the approved redacted
            payload is sent to our server routes and Google Gemini.
          </li>
          <li>
            <strong>Important free-tier notice:</strong> Do not paste confidential client secrets or real personal data.
            Unpaid Gemini API traffic may be used by Google to improve its services. Automatic redaction masks common
            patterns (emails, phone numbers, keys, credentialed URLs) but cannot guarantee full anonymity.
          </li>
          <li>
            Optional local draft saving uses browser <strong>IndexedDB</strong> only when you explicitly click{" "}
            <em>Save locally</em>, with one-click <em>Clear all local data</em>.
          </li>
        </ul>
      </section>

      <section className="space-y-2 rounded-lg border border-[var(--line)] bg-[var(--paper-elevated)] p-5 text-sm">
        <h2 className="font-editorial m-0 text-xl text-[var(--deep)]">3. Known Limitations</h2>
        <ul className="m-0 list-disc space-y-1.5 pl-5 text-[var(--ink)]">
          <li>
            AI semantic verification is decision-support, not a mathematical proof of correctness or legal advice. Human
            review remains essential before signing contracts or quoting fixed prices.
          </li>
          <li>
            In-memory rate limits protect individual serverless instances; free-tier project quotas remain subject to
            Google AI Studio limits. Manual Review mode remains available if AI quotas are exhausted.
          </li>
          <li>
            Cross-source multi-reply conflict resolution, calibrated decision thresholds on the 20-case calibration split,
            and full 100-case held-out BriefBench reporting are scheduled for Round 3.
          </li>
        </ul>
      </section>

      <div>
        <Link
          href="/"
          className="inline-flex min-h-9 items-center rounded-md bg-[var(--deep)] px-4 text-sm font-semibold text-white no-underline hover:bg-[#195342]"
        >
          Open Workspace
        </Link>
      </div>
    </div>
  );
}
