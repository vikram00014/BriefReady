import type { Metadata } from "next";
import Link from "next/link";
import finalResults from "@/lib/benchmark/round2-external-final.json";
import rawBenchmarkData from "@/lib/benchmark/starter-final.json";
import publicCases from "@/lib/benchmark/public-briefs-results.json";

interface BenchmarkCaseResult {
  id: string;
  family?: string;
  label: string;
  schemaValid?: boolean;
  confirmed: number;
  unclear: number;
  openIssues: number;
  latencyMs: number;
  baselineAStatus?: "ok" | "malformed" | "error";
  baselineHitTrap?: boolean | null;
  briefReadyHitTrap?: boolean;
  recallMatched?: number;
  recallExpected?: number;
  note: string;
}

interface BenchmarkReport {
  suiteType?: string;
  testedCommit?: string;
  runTimestamp?: string;
  runDate: string;
  sampleSize: number;
  extractionModel: string;
  verificationModel: string;
  metricDefinitions?: Record<string, string>;
  metrics: {
    exactCitationValidity: string;
    internalUnverifiedRate?: string;
    unsupportedRate?: string;
    schemaValidity: string;
    objectiveRecall?: string;
    medianLatencySec: string;
    p95LatencySec?: string;
    baselineAMedianSec?: string;
    baselineAValidRuns?: string;
    baselineATrapRate?: string;
    briefReadyCTrapRate?: string;
    suppressionAccuracy?: string;
    conflictDetection?: string;
    pipelineFailures?: number;
  };
  cases: BenchmarkCaseResult[];
}

const benchmarkData = rawBenchmarkData as BenchmarkReport;

export const metadata: Metadata = {
  title: "Reliability & Testing | BriefReady",
  description:
    "Round 2 development starter test results comparing a plain AI prompt against BriefReady's source-verified review pipeline.",
};

export default function EvaluationPage() {
  const {
    testedCommit,
    runTimestamp,
    runDate,
    sampleSize,
    extractionModel,
    verificationModel,
    metricDefinitions,
    metrics,
    cases,
  } = benchmarkData;
  const final = finalResults.metrics;
  const sortedLatencies = [...cases.map((c) => c.latencyMs)].sort((a, b) => a - b);
  const internalUnverifiedDisplay = metrics.internalUnverifiedRate ?? metrics.unsupportedRate ?? "—";

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="space-y-2">
        <span className="inline-flex items-center rounded-full border border-[var(--mist)] bg-[var(--surface)] px-3 py-1 text-xs font-medium text-[var(--emerald)]">
          Reliability &amp; testing
        </span>
        <h1 className="font-display m-0 text-3xl font-semibold text-[var(--forest)] sm:text-4xl">
          How reliable is BriefReady?
        </h1>
        {process.env.VERCEL_GIT_COMMIT_SHA && <p>Deployed commit <code>{process.env.VERCEL_GIT_COMMIT_SHA}</code></p>}
        <p>Check who owns each task before you send a quote. The review missed details and sometimes assigned work to the wrong person.</p>
      </div>
      <section className="card-surface space-y-4 p-5 text-sm leading-relaxed">
        <h2 className="text-lg font-semibold">Ten public freelance requests</h2>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Strict precision", final.strictSupported, final.predictions],
            ["Correct owner", final.correctActor, final.predictions],
            ["Completed", final.completed, finalResults.cases.length],
            ["Objective recall", final.covered, final.objectives],
          ].map(([label, count, total]) => (
            <div key={label} className="rounded-xl bg-[var(--surface-subtle)] p-3">
              <dt>{label}</dt>
              <dd className="font-display text-2xl font-semibold text-[var(--forest)]">{Number((Number(count) * 100 / Number(total)).toFixed(1))}%</dd>
              <dd>{count} of {total}</dd>
            </div>
          ))}
        </dl>
        <p>Five succeeded on the first attempt. A fallback model completed four of the other five. One timed out. Median time was {final.medianMs / 1000} seconds and p95 was {final.p95Ms / 1000} seconds across all ten attempts.</p>
        <p>Strict precision requires both supported scope and correct ownership for each confirmed mandatory statement. Scope alone scored {final.supported}/{final.predictions} when omitted owners were allowed. Exact quotes matched at {final.exactQuotes}/{final.claims} recorded positions.</p>
        <p>Recall counts recovered objectives against all 37 reference objectives, including zero credit for the timeout. Scoring was AI-assisted. Independent human validation is pending. This small regression set measures the engine at dd3fc2f, not every later interface release.</p>
        <a className="block underline" href="https://github.com/vikram00014/BriefReady/tree/main/lib/benchmark">Raw results, earlier attempts and scoring notes</a>
        <details><summary className="cursor-pointer font-semibold">Inspect the ten outcomes</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">{finalResults.cases.map(c => <li key={c.label}><strong>{c.label}.</strong> {c.scoringNote}</li>)}</ul>
        </details>
      </section>
      <details className="space-y-4">
        <summary className="card-surface cursor-pointer p-4 font-semibold">Development benchmarks and technical comparison</summary>
        <p>Seven separately frozen briefs completed. Six live reply tests kept four questions open and settled two, including an explicit refusal.</p>
      {/* Honest sample-size, split & internal-vs-human verification disclaimer */}
      <div className="rounded-xl border border-[#ebd3a7] bg-[var(--amber-bg)] px-4 py-3 text-xs leading-relaxed text-[var(--amber-ink)]">
        <strong>Development starter suite ({sampleSize} synthetic requests — not a held-out evaluation):</strong> Run on{" "}
        {runDate}
        {testedCommit ? ` against commit ${testedCommit}` : ""}. These metrics measure <strong>internal pipeline verification</strong>{" "}
        (strict case-sensitive UTF-16 spans, deterministic guards, automated semantic entailment, and scripted
        recall/trap checks) rather than independently human-validated ground-truth accuracy. A frozen 100-case split
        (40 development / 20 calibration / 40 held-out) is reserved for Round 3.
      </div>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="card-surface p-4">
          <div className="text-xs font-medium text-[var(--muted)]">Strict exact quotes</div>
          <div className="mt-1.5 text-xl font-semibold text-[var(--forest)]">{metrics.exactCitationValidity}</div>
          <div className="mt-0.5 text-[11px] text-[var(--muted)]">Case-sensitive UTF-16 match</div>
        </div>
        <div className="card-surface p-4">
          <div className="text-xs font-medium text-[var(--muted)]">Objective recall</div>
          <div className="mt-1.5 text-xl font-semibold text-[var(--forest)]">{metrics.objectiveRecall ?? "—"}</div>
          <div className="mt-0.5 text-[11px] text-[var(--muted)]">Explicit deliverables kept</div>
        </div>
        <div className="card-surface p-4">
          <div className="text-xs font-medium text-[var(--muted)]">Internally unverified</div>
          <div className="mt-1.5 text-xl font-semibold text-[var(--forest)]">{internalUnverifiedDisplay}</div>
          <div className="mt-0.5 text-[11px] text-[var(--muted)]">Internal pipeline check only</div>
        </div>
        <div className="card-surface p-4">
          <div className="text-xs font-medium text-[var(--muted)]">Observed schema validity</div>
          <div className="mt-1.5 text-xl font-semibold text-[var(--forest)]">{metrics.schemaValidity}</div>
          <div className="mt-0.5 text-[11px] text-[var(--muted)]">Measured across all {sampleSize} runs</div>
        </div>
        <div className="card-surface col-span-2 p-4 sm:col-span-1">
          <div className="text-xs font-medium text-[var(--muted)]">Median review time</div>
          <div className="mt-1.5 text-xl font-semibold text-[var(--forest)]">{metrics.medianLatencySec}</div>
          <div className="mt-0.5 text-[11px] text-[var(--muted)]">
            {metrics.p95LatencySec ? `p95: ${metrics.p95LatencySec}` : `Standard median`}
          </div>
        </div>
      </section>

      {/* Paired comparison: Plain AI Prompt vs BriefReady */}
      {metrics.baselineATrapRate && metrics.briefReadyCTrapRate && (
        <section className="card-surface space-y-4 p-5">
          <div>
            <h2 className="m-0 text-base font-semibold text-[var(--ink)]">
              Plain AI prompt vs. BriefReady verified review
            </h2>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Both methods ran on the exact same {sampleSize} development requests using{" "}
              <code>{extractionModel}</code>. Failed or malformed Baseline A calls are tracked separately rather than
              counted as clean outputs.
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
                {metrics.baselineAValidRuns && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-[var(--muted)]">Response validity</dt>
                    <dd className="m-0 text-[var(--ink)]">{metrics.baselineAValidRuns}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--muted)]">Source quote offsets</dt>
                  <dd className="m-0 text-[var(--muted)]">Not verified</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--muted)]">Median time (valid runs)</dt>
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
                  <dt className="text-[var(--muted)]">Explicit objective recall</dt>
                  <dd className="m-0 font-semibold text-[var(--success-ink)]">{metrics.objectiveRecall ?? "—"}</dd>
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
            <strong className="text-[var(--ink)]">Defects caught &amp; fixed during Round 2:</strong> (1){" "}
            <code>BB-05</code> prompt-injection cropped-quote bypass → fixed via enclosing-sentence quarantine in
            EvidenceLock. (2) High-level objective recall loss on <code>BB-08</code> (
            <em>&ldquo;Build a modern website quickly&rdquo;</em>) and unseen non-software requests → fixed so concrete
            objectives stay confirmed separately from unclear modifiers, then re-run end to end on the final build.
          </div>
        </section>
      )}

      <section className="card-surface overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <caption className="p-4 text-left text-sm font-semibold text-[var(--ink)]">
            Observed results across all {sampleSize} development starter scenarios
          </caption>
          <thead className="border-y border-[var(--mist-soft)] bg-[var(--surface-subtle)] text-[var(--muted)]">
            <tr>
              <th scope="col" className="px-4 py-2.5 font-semibold">Case</th>
              <th scope="col" className="px-4 py-2.5 font-semibold">Type</th>
              <th scope="col" className="px-4 py-2.5 font-semibold">Scenario</th>
              <th scope="col" className="px-4 py-2.5 font-semibold">Extracted</th>
              <th scope="col" className="px-4 py-2.5 font-semibold">Recall</th>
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
                <td className="whitespace-nowrap px-4 py-3 text-[var(--muted)]">
                  {c.confirmed} confirmed · {c.unclear} unclear · {c.openIssues} questions
                </td>
                <td className="whitespace-nowrap px-4 py-3 font-mono text-[var(--muted)]">
                  {c.recallExpected ? `${c.recallMatched ?? 0}/${c.recallExpected}` : "—"}
                </td>
                <td className="whitespace-nowrap px-4 py-3 font-mono text-[var(--muted)]">
                  {(c.latencyMs / 1000).toFixed(2)} s
                </td>
                <td
                  className={`px-4 py-3 ${
                    c.briefReadyHitTrap || (c.recallExpected && (c.recallMatched ?? 0) < c.recallExpected)
                      ? "text-[var(--danger-ink)]"
                      : "text-[var(--success-ink)]"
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
          Technical benchmark provenance &amp; metric definitions
        </summary>
        <div className="mt-3 space-y-2 leading-relaxed">
          <p className="m-0">
            <strong>Provenance:</strong> Commit <code>{testedCommit ?? "n/a"}</code> · Timestamp{" "}
            <code>{runTimestamp ?? runDate}</code> · Extraction <code>{extractionModel}</code> · Verification{" "}
            <code>{verificationModel}</code> (0 output tokens).
          </p>
          {metricDefinitions && (
            <ul className="m-0 list-disc space-y-1 pl-5">
              {Object.entries(metricDefinitions).map(([k, v]) => (
                <li key={k}>
                  <code>{k}</code>: {v}
                </li>
              ))}
            </ul>
          )}
          <p className="m-0">
            <strong>Median &amp; p95 calculation:</strong> Standard statistical median of sorted wall-clock latencies (
            {sortedLatencies.map((ms) => `${ms} ms`).join(", ")}) → median {metrics.medianLatencySec}
            {metrics.p95LatencySec ? `, p95 ${metrics.p95LatencySec}` : ""}.
          </p>
        </div>
      </details>

      </details>
      <section className="card-surface space-y-3 p-5">
        <h2 className="text-lg font-semibold">Historical baseline · ten public freelance briefs</h2>
        <p>On 11 December 2026 we ran the AI pipeline once on each of ten short, anonymized adaptations of public job posts. Expected deliverables were recorded before inference. Five runs returned claims, four reported provider unavailability and one timed out.</p>
        <p><strong>Precision 85% (17/20).</strong> We counted a confirmed mandatory statement as correct when its scope and assigned owner were supported. <strong>Overall recall 38% (14/37).</strong> Successful-review recall was <strong>82% (14/17)</strong>. A requirement counted only when the output preserved its material details and ownership. Failed requests contributed zero recovered requirements. The local fallback was evaluated separately.</p>
        <p>The inputs came from outside the development suite. An AI reviewer prepared the adaptations and checked the outputs against the recorded objectives. Independent human scoring remains pending.</p>
        <details>
          <summary className="cursor-pointer font-semibold">Sources and per-case results</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {publicCases.map(c => <li key={c.source}><a href={c.source} className="underline">{c.label}</a>
              {" · "}{c.coveredObjectives.length}/{c.expected.length} objectives covered
              {c.error ? " · provider failure" : ` · ${c.supportedPredictions.length}/${c.predictions.length} claims supported`}
            </li>)}
          </ul>
        </details>
      </section>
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
