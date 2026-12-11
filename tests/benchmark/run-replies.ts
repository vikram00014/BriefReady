import { writeFileSync, mkdirSync } from "node:fs";
import { runClarifyPipeline } from "../../lib/ai/pipeline";
import { execSync } from "node:child_process";
import { ProviderError } from "../../lib/ai/gemini";
import { SCHEMA_VERSION } from "../../lib/schemas/briefready";

const cases = [
  ["What is the maximum project budget?", "We can spend up to 600 euros.", true],
  ["What is the maximum project budget?", "Sounds good to me.", false],
  ["What is the maximum project budget?", "Our brand color is blue.", false],
  ["Do you want a printed booklet at launch?", "No, please leave the printed booklet out.", true],
  ["Which platforms and languages must launch?", "Android for now. Languages are still undecided.", false],
  ["When is final delivery due?", "Next Friday or next month; we haven't decided.", false],
] as const;
async function main() {
  mkdirSync("test-results",{recursive:true});
  const results = [];
  for (const [question, reply, expected] of cases) {
    try {
      const proposal = await runClarifyPipeline({schemaVersion:SCHEMA_VERSION, operationId:"reply-benchmark",
        baseRevisionId:"rev-1", mode:"answer", author:"client_clarification", targetIssueId:"ISS-1",
        redactedClarificationText:reply, category:"other", sourceId:"src-reply", existingClaims:[],
        openIssues:[{id:"ISS-1", kind:"missing_decision", category:"decision", title:"Open decision",question}]});
      results.push({question, reply, expected, resolved:proposal.resolvedIssueIds.includes("ISS-1")});
    } catch(error) { results.push({question,reply,expected,error:error instanceof ProviderError ? error.code : "UNEXPECTED"}); }
    writeFileSync(`test-results/replies-${execSync("git rev-parse --short HEAD",{encoding:"utf8"}).trim()}.json`,JSON.stringify(results,null,2));
    await new Promise(resolve => setTimeout(resolve,5000));
  }
}
void main();
