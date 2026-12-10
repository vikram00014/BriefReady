"use client";

import {
  AlertTriangle,
  Check,
  MessageSquarePlus,
  Send,
  ShieldAlert,
  Sparkles,
  User,
  UserCheck,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import { CopyButton } from "@/components/ui/CopyButton";
import type { ClarifyProposalResult } from "@/lib/ai/pipeline";
import { buildClientQuestionsMessage } from "@/lib/analysis/composer";
import { autoRedact } from "@/lib/privacy/redactor";
import type { ProjectRevision, ScopeIssue, SourceRecord } from "@/lib/schemas/briefready";
import { createId } from "@/lib/utils";

interface ClarificationPanelProps {
  revision: ProjectRevision;
  suggestedFollowUpDemo?: string;
  onApplyProposal: (proposal: ClarifyProposalResult, newSource: SourceRecord) => void;
  onApplyManual: (params: {
    issueId: string;
    answerText: string;
    author: "client_clarification" | "user_decision";
  }) => void;
  onMarkNotApplicable: (issueId: string, reason: string) => void;
  onCopyFailed?: (text: string) => void;
}

export function ClarificationPanel({
  revision,
  suggestedFollowUpDemo,
  onApplyProposal,
  onApplyManual,
  onMarkNotApplicable,
  onCopyFailed,
}: ClarificationPanelProps) {
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<Set<string>>(new Set());
  const [showAllQuestions, setShowAllQuestions] = useState(false);

  // Active interactive answer composer state
  const [answeringIssueId, setAnsweringIssueId] = useState<string | null>(null);
  const [answerText, setAnswerText] = useState("");
  const [author, setAuthor] = useState<"client_clarification" | "user_decision">("client_clarification");
  const [pendingPreview, setPendingPreview] = useState<{
    proposal: ClarifyProposalResult;
    newSource: SourceRecord;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Scope Guardian (follow-up client message check)
  const [followUpText, setFollowUpText] = useState("");
  const [scopeLoading, setScopeLoading] = useState(false);

  const openIssues = revision.issues.filter((i) => i.state === "open");
  const resolvedIssues = revision.issues.filter((i) => i.state === "resolved");
  const visibleOpen = showAllQuestions ? openIssues : openIssues.slice(0, 6);

  const toggleSelectQuestion = (id: string) => {
    setSelectedQuestionIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const runServerClarify = async (params: {
    mode: "answer" | "scope_check";
    text: string;
    issueId?: string;
    authorType: "client_clarification" | "user_decision";
  }) => {
    const trimmed = params.text.trim();
    if (!trimmed) return;

    if (params.mode === "scope_check") setScopeLoading(true);
    else setLoading(true);
    setErrorMsg(null);
    setPendingPreview(null);

    const redaction = autoRedact(trimmed);
    const sourceId = createId("src");
    const operationId = createId("op");

    try {
      const resp = await fetch("/api/clarify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schemaVersion: "1.0.0",
          operationId,
          baseRevisionId: revision.revisionId,
          mode: params.mode,
          author: params.authorType,
          targetIssueId: params.issueId,
          sourceId,
          redactedClarificationText: redaction.redactedText,
          category: revision.categoryOverride ?? revision.category,
          existingClaims: revision.claims.map((c) => ({
            id: c.id,
            type: c.type,
            actor: c.actor,
            statement: c.statement,
            status: c.status,
            modality: c.modality,
          })),
          openIssues: openIssues.map((i) => ({
            id: i.id,
            kind: i.kind,
            category: i.category,
            title: i.title,
            question: i.question,
          })),
        }),
      });

      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        setErrorMsg(data.message ?? "AI revalidation failed. You can still record this answer manually.");
        return;
      }

      const targetTitle = openIssues.find((i) => i.id === params.issueId)?.title;
      const newSource: SourceRecord = {
        id: sourceId,
        version: revision.sources.length + 1,
        type: params.authorType,
        label:
          params.mode === "scope_check"
            ? "Follow-up client message (Scope Guardian)"
            : params.authorType === "client_clarification"
              ? `Client reply · ${targetTitle ?? "Clarification"}`
              : `Proposed by you · ${targetTitle ?? "Decision"}`,
        originalText: trimmed,
        redactedText: redaction.redactedText,
        redactionSegments: redaction.segments,
        createdAt: new Date().toISOString(),
        linkedIssueId: params.issueId,
      };

      setPendingPreview({ proposal: data.proposal as ClarifyProposalResult, newSource });
    } catch {
      setErrorMsg("Network error during revalidation. Use 'Save directly (manual)' below so your answer isn't lost.");
    } finally {
      setLoading(false);
      setScopeLoading(false);
    }
  };

  const commitPreview = () => {
    if (!pendingPreview) return;
    onApplyProposal(pendingPreview.proposal, pendingPreview.newSource);
    setPendingPreview(null);
    setAnsweringIssueId(null);
    setAnswerText("");
    setFollowUpText("");
  };

  const renderIssueCard = (issue: ScopeIssue, idx: number) => {
    const isAnswering = answeringIssueId === issue.id;
    const isSelected = selectedQuestionIds.has(issue.id);

    return (
      <li
        key={issue.id}
        className="rounded-lg border border-[var(--line)] bg-[var(--paper-elevated)] p-3.5 transition-colors"
      >
        <div className="flex items-start gap-2.5">
          <input
            type="checkbox"
            id={`q-select-${issue.id}`}
            checked={isSelected}
            onChange={() => toggleSelectQuestion(issue.id)}
            aria-label={`Select question ${idx + 1}: ${issue.title}`}
            className="mt-1 h-4 w-4 cursor-pointer accent-[var(--deep)]"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[11px] font-bold text-[var(--green)]">#{idx + 1}</span>
              <span className="text-sm font-semibold text-[var(--deep)]">{issue.title}</span>
              {issue.scoreReasons.map((reason) => (
                <span
                  key={reason}
                  className={
                    reason === "Conflicting scope"
                      ? "rounded bg-[var(--danger-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--danger-ink)]"
                      : "rounded bg-[var(--stone)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--muted)]"
                  }
                >
                  {reason}
                </span>
              ))}
            </div>

            <p className="mt-1.5 text-sm font-medium text-[var(--ink)]">{issue.question}</p>
            <p className="mt-1 text-xs text-[var(--muted)]">{issue.rationale}</p>

            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (isAnswering) {
                    setAnsweringIssueId(null);
                    setPendingPreview(null);
                  } else {
                    setAnsweringIssueId(issue.id);
                    setAnswerText("");
                    setErrorMsg(null);
                    setPendingPreview(null);
                  }
                }}
                className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md bg-[var(--deep)] px-3 text-xs font-semibold text-white hover:bg-[#195342]"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
                {isAnswering ? "Close" : "Record answer"}
              </button>

              <CopyButton
                size="sm"
                variant="secondary"
                label="Copy question"
                ariaLabel={`Copy question: ${issue.title}`}
                getText={() => issue.question}
                onCopyFailed={onCopyFailed}
              />

              <button
                type="button"
                onClick={() => onMarkNotApplicable(issue.id, "Marked not applicable by reviewer")}
                className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md px-2 text-xs text-[var(--muted)] hover:bg-[var(--stone)] hover:text-[var(--ink)]"
              >
                <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Not applicable
              </button>
            </div>

            {isAnswering && (
              <div className="mt-3 space-y-3 rounded-md border border-[var(--line)] bg-[var(--paper)] p-3">
                {issue.suggestedOptions.length > 0 && (
                  <div>
                    <span className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                      Quick-select options (or type custom reply below)
                    </span>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {issue.suggestedOptions.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setAnswerText(opt)}
                          className="pressable min-h-8 cursor-pointer rounded-full border border-[var(--line)] bg-[var(--stone)] px-2.5 py-1 text-xs font-medium text-[var(--deep)] hover:border-[var(--green)] hover:bg-[var(--mint)]/40"
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <fieldset className="m-0 border-0 p-0">
                  <legend className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                    Who supplied this answer?
                  </legend>
                  <div className="flex flex-wrap gap-2">
                    <label className="flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md border border-[var(--line)] bg-[var(--paper-elevated)] px-2.5 py-1 text-xs font-medium">
                      <input
                        type="radio"
                        name={`author-${issue.id}`}
                        checked={author === "client_clarification"}
                        onChange={() => setAuthor("client_clarification")}
                        className="accent-[var(--deep)]"
                      />
                      <UserCheck className="h-3.5 w-3.5 text-[var(--mint-ink)]" aria-hidden="true" />
                      Client reply (updates confirmed scope)
                    </label>
                    <label className="flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md border border-[var(--line)] bg-[var(--paper-elevated)] px-2.5 py-1 text-xs font-medium">
                      <input
                        type="radio"
                        name={`author-${issue.id}`}
                        checked={author === "user_decision"}
                        onChange={() => setAuthor("user_decision")}
                        className="accent-[var(--deep)]"
                      />
                      <User className="h-3.5 w-3.5 text-[var(--amber-ink)]" aria-hidden="true" />
                      Proposed by you (keeps client decision open)
                    </label>
                  </div>
                </fieldset>

                <div>
                  <label htmlFor={`answer-input-${issue.id}`} className="mb-1 block text-xs font-semibold text-[var(--deep)]">
                    Clarification wording
                  </label>
                  <textarea
                    id={`answer-input-${issue.id}`}
                    rows={2}
                    value={answerText}
                    onChange={(e) => setAnswerText(e.target.value)}
                    placeholder="e.g., The four pages are Home, Menu, About, and Contact. Launch by 15 February 2027."
                    className="w-full rounded-md border border-[var(--line)] bg-[var(--paper-elevated)] p-2.5 text-sm text-[var(--ink)]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={loading || !answerText.trim()}
                    onClick={() =>
                      runServerClarify({
                        mode: "answer",
                        text: answerText,
                        issueId: issue.id,
                        authorType: author,
                      })
                    }
                    className="pressable inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md bg-[var(--deep)] px-3.5 text-xs font-semibold text-white hover:bg-[#195342] disabled:opacity-50"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    {loading ? "Checking impact..." : "Verify & preview update"}
                  </button>

                  <button
                    type="button"
                    disabled={loading || !answerText.trim()}
                    onClick={() => {
                      onApplyManual({ issueId: issue.id, answerText, author });
                      setAnsweringIssueId(null);
                      setAnswerText("");
                    }}
                    className="pressable inline-flex min-h-9 cursor-pointer items-center rounded-md border border-[var(--line)] bg-[var(--stone)] px-3 text-xs font-medium text-[var(--deep)] hover:bg-[#e5ebe3] disabled:opacity-50"
                  >
                    Save directly (manual)
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </li>
    );
  };

  return (
    <div className="space-y-6">
      {/* Before / After Preview Card when AI returns a revision-bound proposal */}
      {pendingPreview && (
        <div className="rounded-lg border-2 border-[var(--green)] bg-[var(--paper)] p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-editorial m-0 text-base text-[var(--deep)]">
              Preview Scope Update (Before Applying)
            </h3>
            <span className="rounded bg-[var(--stone)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted)]">
              Base: {pendingPreview.proposal.baseRevisionId}
            </span>
          </div>

          <p className="mt-1.5 text-sm text-[var(--ink)]">{pendingPreview.proposal.summary}</p>

          <div className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
            <div className="rounded-md bg-[var(--stone)] p-3">
              <div className="font-semibold text-[var(--deep)]">New / updated requirements</div>
              {pendingPreview.proposal.addedClaims.length === 0 ? (
                <p className="mt-1 text-[var(--muted)]">No new atomic requirements extracted.</p>
              ) : (
                <ul className="mt-1 mb-0 list-disc space-y-1 pl-4">
                  {pendingPreview.proposal.addedClaims.map((c) => (
                    <li key={c.id}>
                      <strong>{c.statement}</strong> ({c.status} · {c.modality})
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-md bg-[var(--stone)] p-3">
              <div className="font-semibold text-[var(--deep)]">Decisions resolved &amp; conflicts</div>
              <p className="mt-1 text-[var(--muted)]">
                Resolved open questions: <strong>{pendingPreview.proposal.resolvedIssueIds.length}</strong>
              </p>
              {pendingPreview.proposal.contradictedClaimIds.length > 0 && (
                <p className="mt-1 font-semibold text-[var(--danger-ink)]">
                  Contradicts earlier claim(s): {pendingPreview.proposal.contradictedClaimIds.join(", ")}
                </p>
              )}
              {pendingPreview.proposal.scopeAlert && (
                <p className="mt-1 font-semibold text-[var(--amber-ink)]">
                  Scope Guardian: {pendingPreview.proposal.scopeAlert.severity.replace("_", " ")} detected
                </p>
              )}
            </div>
          </div>

          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={commitPreview}
              className="pressable inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md bg-[var(--deep)] px-4 text-xs font-semibold text-white hover:bg-[#195342]"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Apply to brief &amp; checklist
            </button>
            <button
              type="button"
              onClick={() => setPendingPreview(null)}
              className="pressable inline-flex min-h-9 cursor-pointer items-center rounded-md border border-[var(--line)] bg-[var(--paper)] px-3 text-xs font-medium text-[var(--ink)] hover:bg-[var(--stone)]"
            >
              Discard preview
            </button>
          </div>
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="rounded-md border border-[#e3b8b5] bg-[var(--danger-bg)] p-3 text-xs text-[var(--danger-ink)]">
          {errorMsg}
        </div>
      )}

      {/* Prioritised Client Questions */}
      <section aria-labelledby="questions-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="questions-heading" className="font-editorial m-0 text-lg text-[var(--deep)]">
              Prioritised Questions for the Client ({openIssues.length})
            </h2>
            <p className="m-0 text-xs text-[var(--muted)]">
              Ranked by conflicts, estimate blockers, and scope impact. Copy a ready-to-send message or record answers below.
            </p>
          </div>

          <CopyButton
            variant="primary"
            size="sm"
            label={selectedQuestionIds.size > 0 ? `Copy message (${selectedQuestionIds.size})` : "Copy client message"}
            getText={() => buildClientQuestionsMessage(revision.projectTitle, revision.issues, selectedQuestionIds)}
            onCopyFailed={onCopyFailed}
          />
        </div>

        {openIssues.length === 0 ? (
          <div className="rounded-lg border border-[var(--line-soft)] bg-[var(--mint)]/30 p-4 text-sm text-[var(--mint-ink)]">
            All prioritised questions are resolved! Review the Brief &amp; Checklist tab before sending.
          </div>
        ) : (
          <ol className="m-0 list-none space-y-2.5 p-0">
            {visibleOpen.map((iss, idx) => renderIssueCard(iss, idx))}
          </ol>
        )}

        {openIssues.length > 6 && (
          <button
            type="button"
            onClick={() => setShowAllQuestions((v) => !v)}
            className="pressable inline-flex min-h-8 cursor-pointer items-center text-xs font-semibold text-[var(--green)] underline underline-offset-2"
          >
            {showAllQuestions ? "Show top 6 questions" : `Show all ${openIssues.length} open questions`}
          </button>
        )}
      </section>

      {/* Scope Guardian — Follow-Up Change & Scope Creep Detector */}
      <section
        aria-labelledby="scope-guardian-heading"
        className="rounded-lg border border-[var(--line)] bg-[var(--stone)] p-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[var(--deep)]" aria-hidden="true" />
            <div>
              <h2 id="scope-guardian-heading" className="font-editorial m-0 text-base text-[var(--deep)]">
                Scope Guardian — Check a Follow-Up Client Message
              </h2>
              <p className="m-0 mt-0.5 text-xs text-[var(--muted)]">
                Paste a later client reply or add-on request. BriefReady compares it against confirmed scope, flags
                scope creep or contradictions, and drafts a polite change-request reply.
              </p>
            </div>
          </div>

          {suggestedFollowUpDemo && (
            <button
              type="button"
              onClick={() => setFollowUpText(suggestedFollowUpDemo)}
              className="pressable inline-flex min-h-8 cursor-pointer items-center rounded-md border border-[var(--line)] bg-[var(--paper)] px-2.5 text-xs font-medium text-[var(--deep)] hover:bg-[var(--mint)]/40"
            >
              Load sample follow-up
            </button>
          )}
        </div>

        <div className="mt-3 space-y-2.5">
          <label htmlFor="scope-guardian-input" className="visually-hidden">
            Follow-up client message
          </label>
          <textarea
            id="scope-guardian-input"
            rows={3}
            value={followUpText}
            onChange={(e) => setFollowUpText(e.target.value)}
            placeholder="Paste a new client reply (e.g., 'Also please add customer accounts, online checkout, and an admin panel for the same budget.')"
            className="w-full rounded-md border border-[var(--line)] bg-[var(--paper)] p-2.5 text-sm text-[var(--ink)]"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={scopeLoading || !followUpText.trim()}
              onClick={() =>
                runServerClarify({
                  mode: "scope_check",
                  text: followUpText,
                  authorType: "client_clarification",
                })
              }
              className="pressable inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md bg-[var(--deep)] px-3.5 text-xs font-semibold text-white hover:bg-[#195342] disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {scopeLoading ? "Comparing against active scope..." : "Check for scope change & update"}
            </button>
          </div>
        </div>

        {/* Recorded Scope Guardian Alerts */}
        {revision.scopeAlerts.length > 0 && (
          <div className="mt-4 space-y-3 border-t border-[var(--line-soft)] pt-3">
            {revision.scopeAlerts.map((alert) => (
              <div
                key={alert.id}
                className="rounded-md border border-[#d7c28a] bg-[var(--paper)] p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-bold text-[var(--amber-ink)]">
                    <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                    {alert.severity === "major_expansion"
                      ? "Major Scope Expansion Detected"
                      : alert.severity === "conflict"
                        ? "Scope Conflict Detected"
                        : "Scope Update Detected"}
                  </span>
                  <CopyButton
                    size="sm"
                    variant="secondary"
                    label="Copy client reply"
                    getText={() => alert.suggestedClientReply}
                    onCopyFailed={onCopyFailed}
                  />
                </div>

                <p className="mt-1.5 text-sm text-[var(--ink)]">{alert.summary}</p>

                {alert.addedItems.length > 0 && (
                  <div className="mt-2">
                    <span className="font-semibold text-[var(--deep)]">New additions outside initial scope:</span>
                    <ul className="mt-1 mb-0 list-disc pl-4 text-[var(--ink)]">
                      {alert.addedItems.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {alert.affectedAreas.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {alert.affectedAreas.map((area) => (
                      <span
                        key={area}
                        className="rounded bg-[var(--amber-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--amber-ink)]"
                      >
                        Affects: {area}
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-3 rounded border border-[var(--line-soft)] bg-[var(--stone)] p-2.5">
                  <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                    Suggested professional reply (review before sending — no prices assumed)
                  </div>
                  <p className="m-0 whitespace-pre-wrap text-xs text-[var(--ink)]">
                    {alert.suggestedClientReply}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {resolvedIssues.length > 0 && (
        <section aria-label="Resolved questions" className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
            Resolved Decisions ({resolvedIssues.length})
          </h3>
          <ul className="m-0 list-none space-y-1.5 p-0 text-xs">
            {resolvedIssues.map((iss) => (
              <li
                key={iss.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--line-soft)] bg-[var(--mint)]/25 px-3 py-2"
              >
                <span>
                  <strong className="text-[var(--mint-ink)]">✓ {iss.title}</strong> — {iss.resolvedAnswer}
                </span>
                <span className="text-[11px] text-[var(--muted)]">
                  {iss.resolvedAuthor === "client_clarification" ? "Client reply" : "Builder note"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
