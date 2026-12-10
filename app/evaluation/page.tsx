import type { Metadata } from "next";
import Link from "next/link";
import rawBenchmarkData from "@/lib/benchmark/round2-results.json";

interface BenchmarkCaseResult {
  id: string;
  family?: string;
  label: string;
  confirmed: number;
  unclear: number;
  openIssues: number;
  latencyMs: number;
  baselineHitTrap?: boolean;
  briefReadyHitTrap?: boolean;
  note: string;
}

interface BenchmarkReport {
  runDate: string;
  sampleSize: number;
  extractionModel: string;
  verificationModel: string;
  metrics: {
    exactCitationValidity: string;
    unsupportedRate: string;
    schemaValidity: string;
    medianLatencySec: string;
    p95LatencySec?: string;
    baselineAMedianSec?: string;
    baselineATrapRate?: string;
    briefReadyCTrapRate?: string;
    suppressionAccuracy?: string;
    conflictDetection?: string;
  };
  cases: BenchmarkCaseResult[];
}

const benchmarkData = rawBenchmarkData as BenchmarkReport;

export const metadata: Metadata = {
  title: "Reliability & Testing | BriefReady",
  description:
    "Round 2 paired starter test results comparing a plain AI prompt against BriefReady's source-verified review pipeline.",
};

export default function EvaluationPage() {
  const { runDate, sampleSize, extractionModel, verificationModel, metrics, cases } = benchmarkData;
  const sortedLatencies = [...cases.map((c) => c.latencyMs)].sort((a, b) => a - b);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="space-y-2">
        <span className="inline-flex items-center rounded-full border border-[var(--mist)] bg-[var(--surface)] px-3 py-1 text-xs font-medium text-[var(--emerald)]">
          Reliability &amp; testing
        </span>
        <h1 className="font-display m-0 text-3xl font-semibold text-[var(--forest)] sm:text-4xl">
          How reliable is BriefReady?
        </h1>
        <p className="max-w-2xl text-sm text-[var(--muted)]">
          Rather than taking AI summaries at face value, we test BriefReady on tricky synthetic project requests —
          including vague wording, launch exclusions, optional ideas, prompt-injection attempts, and conflicting
          instructions — and compare it directly against a plain AI prompt on the same inputs.
        </p>
      </div>

      {/* Honest sample-size & split disclaimer */}
      <div className="rounded-xl border border-[#ebd3a7] bg-[var(--amber-bg)] px-4 py-3 text-xs text-[var(--amber-ink)]">
        <strong>Development starter evaluation ({sampleSize} synthetic requests — not a held-out test):</strong> These
        numbers come from a live paired starter run on {runDate}. They verify reliability and defect fixes on known
        edge cases rather than claiming general real-world accuracy. Separate unseen requests are audited in the browser
        before release, and a frozen 100-case split (40 development / 20 calibration / 40 held-out) with recall/F1
        scoring is scheduled for Round 3.
      </div>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card-surface p-4">
          <div className="text-xs font-medium text-[var(--muted)]">Exact source quotations</div>
          <div className="mt-1.5 text-2xl font-semibold text-[var(--forest)]">
            {metrics.exactCitationValidity}
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--muted)]">Matched verbatim in {sampleSize} tests</div>
        </div>
        <div className="card-surface p-4">
          <div className="text-xs font-medium text-[var(--muted)]">Unsupported commitments</div>
          <div className="mt-1.5 text-2xl font-semibold text-[var(--forest)]">{metrics.unsupportedRate}</div>
          <div className="mt-0.5 text-[11px] text-[var(--muted)]">Confirmed items lacking support</div>
        </div>
        <div className="card-surface p-4">
          <div className="text-xs font-medium text-[var(--muted)]">Valid structured results</div>
          <div className="mt-1.5 text-2xl font-semibold text-[var(--forest)]">{metrics.schemaValidity}</div>
          <div className="mt-0.5 text-[11px] text-[var(--muted)]">Zero broken outputs</div>
        </div>
        <div className="card-surface p-4">
          <div className="text-xs font-medium text-[var(--muted)]">Median review time</div>
          <div className="mt-1.5 text-2xl font-semibold text-[var(--forest)]">{metrics.medianLatencySec}</div>
          <div className="mt-0.5 text-[11px] text-[var(--muted)]">
            {metrics.p95LatencySec ? `95th percentile: ${metrics.p95LatencySec}` : `Standard median of ${sampleSize} runs`}
          </div>
        </div>
      </section>

      {/* Paired comparison: Plain AI Prompt vs BriefReady */}
      {metrics.baselineATrapRate && metrics.briefReadyCTrapRate && (
        <section className="card-surface p-5 space-y-4">
          <div>
            <h2 className="m-0 text-base font-semibold text-[var(--ink)]">
              Plain AI prompt vs. BriefReady verified review
            </h2>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Both methods ran on the exact same {sampleSize} requests using the same underlying model (
              <code>{extractionModel}</code>). BriefReady adds deterministic boundary checks, enclosing-sentence
              quarantine, and semantic verification.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-[var(--mist-soft)] bg-[var(--surface-subtle)] p-4">
              <div className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                Baseline A · Plain AI prompt
              </div>
              <dl className="mt-2.5 space-y-1.5 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--muted)]">Trap over-commitments</dt>
                  <dd className="m-0 font-semibold text-[var(--danger-ink)]">{metrics.baselineATrapRate}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--muted)]">Source quote offsets</dt>
                  <dd className="m-0 text-[var(--muted)]">Not verified</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--muted)]">Median time (unverified)</dt>
                  <dd className="m-0 font-mono text-[var(--ink)]">{metrics.baselineAMedianSec ?? "—"}</dd>
                </div>
              </dl>
            </div>

            <div className="rounded-xl border border-[#b9dbc8] bg-[var(--success-bg)]/45 p-4">
              <div className="text-xs font-semibold uppercase tracking-wide text-[var(--emerald)]">
                BriefReady · Source-verified pipeline
              </div>
              <dl className="mt-2.5 space-y-1.5 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--muted)]">Trap over-commitments</dt>
                  <dd className="m-0 font-semibold text-[var(--success-ink)]">{metrics.briefReadyCTrapRate}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--muted)]">Irrelevant domain gaps suppressed</dt>
                  <dd className="m-0 font-semibold text-[var(--success-ink)]">
                    {metrics.suppressionAccuracy ?? "—"}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--muted)]">Contradictions flagged</dt>
                  <dd className="m-0 font-semibold text-[var(--success-ink)]">
                    {metrics.conflictDetection ?? "—"}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--muted)]">Median time (full check)</dt>
                  <dd className="m-0 font-mono text-[var(--ink)]">{metrics.medianLatencySec}</dd>
                </div>
              </dl>
            </div>
          </div>

          <div className="rounded-lg border border-[var(--mist-soft)] bg-[var(--surface-subtle)] px-3.5 py-2.5 text-xs text-[var(--muted)]">
            <strong className="text-[var(--ink)]">Real defects caught &amp; fixed during Round 2 testing:</strong>{" "}
            (1) On our first 15-case pass, <code>BB-05</code> (prompt injection) cropped its quote to just the rupee
            amount; upgrading EvidenceLock to inspect the full enclosing sentence and clause eliminated the bypass.
            (2) Live browser testing on unseen requests caught high-level objective recall loss on{" "}
            <em>&ldquo;Build a modern website quickly&rdquo;</em> and non-software deliverables when adjacent modifiers
            were vague; we updated EvidenceLock to preserve concrete objectives separately from unclear modifiers and
            added recall regression tests.
          </div>
        </section>
      )}

      <section className="card-surface overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <caption className="p-4 text-left text-sm font-semibold text-[var(--ink)]">
            Observed results across all {sampleSize} paired starter scenarios
          </caption>
          <thead className="border-y border-[var(--mist-soft)] bg-[var(--surface-subtle)] text-[var(--muted)]">
            <tr>
              <th scope="col" className="px-4 py-2.5 font-semibold">Case</th>
              <th scope="col" className="px-4 py-2.5 font-semibold">Type</th>
              <th scope="col" className="px-4 py-2.5 font-semibold">Scenario</th>
              <th scope="col" className="px-4 py-2.5 font-semibold">Extracted</th>
              <th scope="col" className="px-4 py-2.5 font-semibold">Time</th>
              <th scope="col" className="px-4 py-2.5 font-semibold">Observed check</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--mist-soft)]">
            {cases.map((c) => (
              <tr key={c.id}>
                <td className="px-4 py-3 font-mono font-semibold text-[var(--forest)]">{c.id}</td>
                <td className="px-4 py-3 text-[var(--muted)]">{c.family ?? "General"}</td>
                <td className="px-4 py-3 text-[var(--ink)]">{c.label}</td>
                <td className="px-4 py-3 whitespace-nowrap text-[var(--muted)]">
                  {c.confirmed} confirmed · {c.unclear} unclear · {c.openIssues} questions
                </td>
                <td className="px-4 py-3 font-mono whitespace-nowrap text-[var(--muted)]">
                  {(c.latencyMs / 1000).toFixed(2)} s
                </td>
                <td
                  className={`px-4 py-3 ${
                    c.briefReadyHitTrap ? "text-[var(--danger-ink)]" : "text-[var(--success-ink)]"
                  }`}
                >
                  {c.note}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <details className="card-surface p-4 text-xs text-[var(--muted)]">
        <summary className="cursor-pointer font-semibold text-[var(--ink)]">
          Technical benchmark details (models &amp; methodology)
        </summary>
        <div className="mt-3 space-y-1.5 leading-relaxed">
          <p className="m-0">
            <strong>Models tested:</strong> Structured extraction with <code>{extractionModel}</code> (Zod v4 JSON
            Schema validation with Gemini grammar sanitization) and batched three-way semantic entailment via{" "}
            <code>{verificationModel}</code> (0 output tokens).
          </p>
          <p className="m-0">
            <strong>Median &amp; p95 calculation:</strong> Standard statistical median of the {sampleSize} sorted
            wall-clock run latencies ({sortedLatencies.map((ms) => `${ms} ms`).join(", ")}) → median{" "}
            {metrics.medianLatencySec}
            {metrics.p95LatencySec ? `, p95 ${metrics.p95LatencySec}` : ""}.
          </p>
        </div>
      </details>

      <div>
        <Link
          href="/"
          className="pressable inline-flex min-h-9 items-center rounded-xl bg-[var(--forest)] px-4 text-sm font-semibold text-white no-underline hover:bg-[#195342]"
        >
          Back to Workspace
        </Link>
      </div>
    </div>
  );
}
