import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import publicCases from "./public-briefs.json";
import frozenCases from "./frozen-round2.json";
import { ProviderError } from "../../lib/ai/gemini";
import { runAnalyzePipeline } from "../../lib/ai/pipeline";
import { SCHEMA_VERSION } from "../../lib/schemas/briefready";

// Run with npx tsx --env-file=.env tests/benchmark/run-public-briefs.ts
// Keep the first output for each case, including failures, for subsequent grading.
async function main() {
  const cases = process.argv.includes("--frozen") ? frozenCases : publicCases;
  const suite = cases === frozenCases ? "frozen" : "public";
  const commit = execSync("git rev-parse --short HEAD",{encoding:"utf8"}).trim();
  const results = [];
  mkdirSync("test-results", { recursive: true });
  for (const [index, item] of cases.entries()) {
    const id = `public-${index + 1}`;
    const started = Date.now();
    try {
      const { revision } = await runAnalyzePipeline({
        operationId: id, schemaVersion: SCHEMA_VERSION, sourceId: id,
        redactedText: item.input,
      }, id);
      const predictions = revision.claims.filter(c => c.status === "confirmed" && c.modality === "mandatory")
        .map(c => ({ statement: c.statement, actor: c.actor, quotes: c.evidenceIds.map(id => revision.evidence[id]?.quote), verification: c.verificationState }));
      results.push({ label: item.label, predictions, elapsedMs: Date.now() - started, claimCount: revision.claims.length,
        exactQuotes: Object.values(revision.evidence).filter(e => e.occurrenceState !== "not_found" && item.input.slice(e.start, e.end) === e.quote).length, attempts: revision.metadata?.attempts, verificationMode: revision.metadata?.mode, claims: revision.claims.map(c => ({type:c.type,actor:c.actor,status:c.status,modality:c.modality,statement:c.statement})), model: revision.metadata?.extractionModel });
    } catch (error) {
      results.push({ label: item.label, predictions: [], elapsedMs: Date.now() - started, code: error instanceof ProviderError ? error.code : "UNEXPECTED", error: error instanceof Error ? error.message : "Provider failed" });
    }
    writeFileSync(`test-results/${suite}-${commit}.json`, JSON.stringify(results, null, 2));
    console.log(id, results.at(-1)?.predictions.length, "confirmed");
    if (index + 1 < cases.length) await new Promise(resolve => setTimeout(resolve, 5000));
  }
}

void main();
