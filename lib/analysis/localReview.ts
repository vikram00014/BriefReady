import { detectVagueTermInQuote } from "@/lib/analysis/evidenceLock";
import { MAX_CLAIMS_PER_RUN, type EvidenceSpan, type RequirementClaim } from "@/lib/schemas/briefready";

/** Quote complete source clauses. A person confirms local suggestions before export. */
export function extractLocalCandidates(text: string, sourceId: string) {
  const claims: RequirementClaim[] = [];
  const evidence: Record<string, EvidenceSpan> = {};
  for (const match of text.matchAll(/[^\n;!?।]+?(?:[.!?।](?=\s|$)|(?=[\n;!?।]|$))/gu)) {
    const statement = match[0].trim();
    if (!statement || statement.length > 400) continue;
    if (/\b(?:we(?:['’]?re| are) looking for|please apply|must-have|preferred experience|hourly rate|proposal with)\b/i.test(statement)) continue;
    const vague = detectVagueTermInQuote(statement);
    let type: RequirementClaim["type"];
    if (/\b(?:budget|cost cap)\b|[$€£₹]\s*\d/i.test(statement)) type = "budget";
    else if (/\b(?:we|I) (?:already )?(?:have|own)\b/i.test(statement)) type = "dependency";
    else if (/\b(?:we|I|client)(?:\s+will|['’]ll)\s+(?:supply|provide|send|prepare|deliver|write|create|design|build|handle|manage|configure|approve)\b/i.test(statement)) type = "responsibility";
    else if (/^(?:no |exclude |without )/i.test(statement)) type = "constraint";
    else if (/\b(?:deadline|launch|deliver(?:y)? by|due|within \d+ (?:days|weeks))\b/i.test(statement)) type = "timeline";
    else if (/\b(?:build|create|design|include|add|deliver|edit|produce|prepare|need|pages?|screens?)\b/i.test(statement)) type = "deliverable";
    else if (/\b(?:exclude|without|no|optional|later)\b/i.test(statement)) type = "constraint";
    else if (/बनाओ|बनाएं|चाहिए|\b(?:banao|chahiye|design karo)\b/i.test(statement)) type = "deliverable";
    else if (vague) type = "non_functional";
    else continue;

    const sequence = String(claims.length + 1).padStart(3, "0");
    const id = `EV-${sequence}`;
    const start = match.index + match[0].indexOf(statement);
    evidence[id] = { id, sourceId, quote: statement, start, end: start + statement.length,
      representation: "original", occurrenceState: "disambiguated" };
    const modality = /\b(?:if|depending|subject to)\b/i.test(statement) ? "conditional"
      : /\b(?:maybe|later|optional|might|perhaps)\b/i.test(statement) ? "optional"
      : /नहीं|\b(?:nahi|without|exclude|never|not(?! more than)|no(?! more than))\b/i.test(statement) ? "excluded" : "mandatory";
    claims.push({
      id: `REQ-${sequence}`, type, actor: type === "responsibility" || type === "dependency" ? "client" : "unspecified",
      statement, modality, status: "unclear", verificationState: "exact_only_unverified",
      ambiguityReason: vague?.explanation ?? "Check this source phrase before confirming it.",
      evidenceIds: [id], provenance: "original_client", relations: [], contradictionIds: [],
      userReviewed: false, revision: 1,
    });
    if (claims.length === MAX_CLAIMS_PER_RUN) break;
  }
  return { claims, evidence };
}
