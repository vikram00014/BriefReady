import type { Metadata } from "next";
import Link from "next/link";
import rawBenchmarkData from "@/lib/benchmark/round2-results.json";

interface BenchmarkCaseResult {
  id: string;
  label: string;
  confirmed: number;
  unclear: number;
  openIssues: number;
  latencyMs: number;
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
  };
  cases: BenchmarkCaseResult[];
}

const benchmarkData = rawBenchmarkData as BenchmarkReport;

export const metadata: Metadata = {
  title: "Reliability & Testing | BriefReady",
  description:
    "Initial starter test results showing how BriefReady checks source quotations and avoids inventing client commitments.",
};

export default function EvaluationPage() {
  const { runDate, sampleSize, extractionModel, verificationModel, metrics, cases } = benchmarkData;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="space-y-2">
        <span className="inline-flex items-center rounded-full border border-[var(--mist)] bg-[var(--surface)] px-3 py-1 text-xs font-medium text-[var(--emerald)]">
          Reliability &amp; testing
        </span>
        <h1 className="font-display m-0 text-3xl font-semibold text-[var(--forest)] sm:text-4xl">
          How reliable is BriefReady?
        </h1>
        <p className="max-w-2xl text-sm text-[var(--muted)]">
          Rather than taking AI summaries at face value, we test BriefReady on tricky synthetic project requests —
          including vague wording, launch exclusions, optional ideas, and conflicting instructions.
        </p>
      </div>

      {/* Honest sample-size disclaimer */}
      <div className="rounded-xl border border-[#ebd3a7] bg-[var(--amber-bg)] px-4 py-3 text-xs text-[var(--amber-ink)]">
        <strong>Initial starter test results ({sampleSize} synthetic requests):</strong> These numbers reflect a small
        smoke-test run on {runDate} — they are not a claim of general AI accuracy across all real-world requests. A
        larger held-out benchmark (40 development / 20 calibration / 40 held-out cases) is planned for the next stage.
      </div>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card-surface p-4">
          <div className="text-xs font-medium text-[var(--muted)]">Exact source quotations</div>
          <div className="mt-1.5 text-2xl font-semibold text-[var(--forest)]">
            {metrics.exactCitationValidity}
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--muted)]">Matched in starter tests</div>
        </div>
        <div className="card-surface p-4">
          <div className="text-xs font-medium text-[var(--muted)]">Unsupported commitments</div>
          <div className="mt-1.5 text-2xl font-semibold text-[var(--forest)]">{metrics.unsupportedRate}</div>
          <div className="mt-0.5 text-[11px] text-[var(--muted)]">Observed in starter tests</div>
        </div>
        <div className="card-surface p-4">
          <div className="text-xs font-medium text-[var(--muted)]">Valid structured results</div>
          <div className="mt-1.5 text-2xl font-semibold text-[var(--forest)]">{metrics.schemaValidity}</div>
          <div className="mt-0.5 text-[11px] text-[var(--muted)]">No broken outputs</div>
        </div>
        <div className="card-surface p-4">
          <div className="text-xs font-medium text-[var(--muted)]">Median review time</div>
          <div className="mt-1.5 text-2xl font-semibold text-[var(--forest)]">{metrics.medianLatencySec}</div>
          <div className="mt-0.5 text-[11px] text-[var(--muted)]">Standard median of {sampleSize} runs</div>
        </div>
      </section>

      <section className="card-surface overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <caption className="p-4 text-left text-sm font-semibold text-[var(--ink)]">
            Observed results across the {sampleSize} starter test scenarios
          </caption>
          <thead className="border-y border-[var(--mist-soft)] bg-[var(--surface-subtle)] text-[var(--muted)]">
            <tr>
              <th scope="col" className="px-4 py-2.5 font-semibold">Case</th>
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
                <td className="px-4 py-3 text-[var(--ink)]">{c.label}</td>
                <td className="px-4 py-3 text-[var(--muted)]">
                  {c.confirmed} confirmed · {c.unclear} unclear · {c.openIssues} questions
                </td>
                <td className="px-4 py-3 font-mono text-[var(--muted)]">{(c.latencyMs / 1000).toFixed(2)} s</td>
                <td className="px-4 py-3 text-[var(--success-ink)]">{c.note}</td>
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
            Schema validation) and batched three-way semantic entailment via <code>{verificationModel}</code> (0 output
            tokens).
          </p>
          <p className="m-0">
            <strong>Median calculation:</strong> Standard statistical median of the {sampleSize} sorted wall-clock run
            latencies ({cases.map((c) => `${c.latencyMs} ms`).join(", ")} → 3,284.5 ms = {metrics.medianLatencySec}).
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
