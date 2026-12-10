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
  title: "BriefBench Evaluation | BriefReady",
  description:
    "Transparent benchmark methodology, engineering targets, and measured Round 2 evaluation results for BriefReady.",
};

export default function EvaluationPage() {
  const { runDate, sampleSize, extractionModel, verificationModel, metrics, cases } = benchmarkData;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="space-y-2">
        <div className="kicker">BriefBench · Transparent AI Verification</div>
        <h1 className="font-editorial m-0 text-3xl text-[var(--deep)]">
          Measure what survives verification
        </h1>
        <p className="text-sm text-[var(--muted)]">
          Anyone can generate a plausible project brief. BriefBench evaluates whether BriefReady cites exact verbatim
          phrases, refuses to invent unstated gateways or optional features as mandatory deliverables, and catches
          contradictions and prompt injections.
        </p>
      </div>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-[var(--line)] bg-[var(--paper-elevated)] p-4">
          <div className="text-xs text-[var(--muted)]">Exact Quote Validity</div>
          <div className="font-editorial mt-1 text-2xl text-[var(--deep)]">{metrics.exactCitationValidity}</div>
          <div className="mt-0.5 text-[11px] text-[var(--muted)]">UTF-16 server-verified</div>
        </div>
        <div className="rounded-lg border border-[var(--line)] bg-[var(--paper-elevated)] p-4">
          <div className="text-xs text-[var(--muted)]">Unsupported Commitments</div>
          <div className="font-editorial mt-1 text-2xl text-[var(--deep)]">{metrics.unsupportedRate}</div>
          <div className="mt-0.5 text-[11px] text-[var(--muted)]">Target ≤2% on holdout</div>
        </div>
        <div className="rounded-lg border border-[var(--line)] bg-[var(--paper-elevated)] p-4">
          <div className="text-xs text-[var(--muted)]">Schema Validity</div>
          <div className="font-editorial mt-1 text-2xl text-[var(--deep)]">{metrics.schemaValidity}</div>
          <div className="mt-0.5 text-[11px] text-[var(--muted)]">Zod v4 boundary check</div>
        </div>
        <div className="rounded-lg border border-[var(--line)] bg-[var(--paper-elevated)] p-4">
          <div className="text-xs text-[var(--muted)]">Median Latency (p50)</div>
          <div className="font-editorial mt-1 text-2xl text-[var(--deep)]">{metrics.medianLatencySec}</div>
          <div className="mt-0.5 text-[11px] text-[var(--muted)]">Target &lt;10 s</div>
        </div>
      </section>

      <section className="rounded-lg border border-[var(--line)] bg-[var(--stone)] p-4 text-xs text-[var(--muted)]">
        <strong className="text-[var(--deep)]">Run metadata:</strong> {runDate} · Starter suite size:{" "}
        <strong>{sampleSize} synthetic requests</strong> · Extraction: <code>{extractionModel}</code> · Semantic
        verification: <code>{verificationModel}</code> (0 output tokens). Full 100-case split (40 dev / 20 calibration
        / 40 held-out A vs. B vs. C) is scheduled for Round 3.
      </section>

      <section className="overflow-x-auto rounded-lg border border-[var(--line)] bg-[var(--paper-elevated)]">
        <table className="w-full border-collapse text-left text-xs">
          <caption className="p-3 text-left text-sm font-semibold text-[var(--deep)]">
            Round 2 Starter Benchmark Cases &amp; Observed Behaviour
          </caption>
          <thead className="border-y border-[var(--line)] bg-[var(--stone)] text-[var(--green)]">
            <tr>
              <th scope="col" className="p-2.5">Case</th>
              <th scope="col" className="p-2.5">Domain / Stress</th>
              <th scope="col" className="p-2.5">Confirmed / Unclear</th>
              <th scope="col" className="p-2.5">Latency</th>
              <th scope="col" className="p-2.5">Verification Check</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--line-soft)]">
            {cases.map((c) => (
              <tr key={c.id}>
                <td className="p-2.5 font-mono font-semibold text-[var(--deep)]">{c.id}</td>
                <td className="p-2.5">{c.label}</td>
                <td className="p-2.5">
                  {c.confirmed} confirmed · {c.unclear} unclear · {c.openIssues} questions
                </td>
                <td className="p-2.5 font-mono">{c.latencyMs} ms</td>
                <td className="p-2.5 text-[var(--mint-ink)]">{c.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <div className="pt-2">
        <Link
          href="/"
          className="inline-flex min-h-9 items-center rounded-md bg-[var(--deep)] px-4 text-sm font-semibold text-white no-underline hover:bg-[#195342]"
        >
          Back to Workspace
        </Link>
      </div>
    </div>
  );
}
