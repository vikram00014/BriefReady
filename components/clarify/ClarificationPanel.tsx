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
import { useEffect, useRef, useState } from "react";
import { PrivacyShieldDialog } from "@/components/input/PrivacyShieldDialog";
import { CopyButton } from "@/components/ui/CopyButton";
import type { ClarifyProposalResult } from "@/lib/ai/pipeline";
import { buildClientQuestionsMessage } from "@/lib/analysis/composer";
import type { ProjectRevision, RedactionSegment, ScopeIssue, SourceRecord } from "@/lib/schemas/briefready";
import { createId } from "@/lib/utils";
import { autoRedact } from "@/lib/privacy/redactor";

function clarificationContext(revision: ProjectRevision) {
  const hidden = revision.sources.flatMap(source => source.redactionSegments)
    .filter(segment => segment.kind === "manual").map(segment => segment.originalValue)
    .filter(Boolean).sort((a, b) => b.length - a.length);
  const mask = (text: string) => autoRedact(hidden.reduce((value, term) =>
    value.replaceAll(term, "[HIDDEN]"), text)).redactedText;
  return {
    existingClaims: revision.claims.map(({ id, type, actor, statement, status, modality }) =>
      ({ id, type, actor, statement: mask(statement), status, modality })),
    openIssues: revision.issues.filter(i => i.state === "open").map(({ id, kind, category, title, question }) =>
      ({ id, kind, category: mask(category), title: mask(title), question: mask(question) })),
  };
}

interface ClarificationPanelProps {
  revision: ProjectRevision;
  suggestedFollowUpDemo?: string;
  onApplyProposal: (proposal: ClarifyProposalResult, newSource: SourceRecord) => void;
  onApplyManual: (params: {
    issueId: string;
    answerText: string;
    confirmedAnswer?: boolean;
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

  const [answeringIssueId, setAnsweringIssueId] = useState<string | null>(null);
  const [answerText, setAnswerText] = useState("");
  const [author, setAuthor] = useState<"client_clarification" | "user_decision">("client_clarification");
  const [pendingPreview, setPendingPreview] = useState<{
    proposal: ClarifyProposalResult;
    newSource: SourceRecord;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [followUpText, setFollowUpText] = useState("");
  const [scopeLoading, setScopeLoading] = useState(false);
  const [pendingPrivacyRequest, setPendingPrivacyRequest] = useState<{
    context: ReturnType<typeof clarificationContext>;
    mode: "answer" | "scope_check";
    text: string;
    issueId?: string;
    authorType: "client_clarification" | "user_decision";
  } | null>(null);
  const activeRequest = useRef<AbortController | null>(null);
  useEffect(() => () => { activeRequest.current?.abort(); activeRequest.current = null; }, [revision.revisionId]);
  const previewRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (pendingPreview && previewRef.current) {
      previewRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [pendingPreview]);

  const openIssues = revision.issues.filter((i) => i.state === "open");
  const resolvedIssues = revision.issues.filter((i) => i.state === "resolved");
  const visibleOpen = showAllQuestions ? openIssues : openIssues.slice(0, 3);

  const primaryPriorityBadge = (issue: ScopeIssue): { label: string; isConflict: boolean } | null => {
    if (issue.kind === "contradiction" || issue.scoreReasons.includes("Conflicting scope")) {
      return { label: "Conflict", isConflict: true };
    }
    if (issue.scoreReasons.includes("Blocks estimate")) {
      return { label: "Blocks quote", isConflict: false };
    }
    if (issue.scoreReasons.includes("Impacts scope")) {
      return { label: "Scope", isConflict: false };
    }
    if (issue.scoreReasons.includes("Impacts timeline/budget")) {
      return { label: "Timeline & budget", isConflict: false };
    }
    if (issue.scoreReasons.includes("Acceptance criteria")) {
      return { label: "Sign-off", isConflict: false };
    }
    return null;
  };

  const toggleSelectQuestion = (id: string) => {
    setSelectedQuestionIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const requestServerClarify = (params: {
    mode: "answer" | "scope_check";
    text: string;
    issueId?: string;
    authorType: "client_clarification" | "user_decision";
  }) => {
    const trimmed = params.text.trim();
    if (!trimmed) return;
    setErrorMsg(null);
    setPendingPrivacyRequest({ ...params, text: trimmed, context: clarificationContext(revision) });
  };

  const runServerClarify = async (
    params: {
      context: ReturnType<typeof clarificationContext>;
      mode: "answer" | "scope_check";
      issueId?: string;
      authorType: "client_clarification" | "user_decision";
    },
    approved: {
      originalText: string;
      redactedText: string;
      segments: RedactionSegment[];
      includeContext: boolean;
      context?: ReturnType<typeof clarificationContext>;
    }
  ) => {
    if (activeRequest.current) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    setPendingPrivacyRequest(null);
    if (params.mode === "scope_check") setScopeLoading(true);
    else setLoading(true);
    setErrorMsg(null);
    setPendingPreview(null);

    const sourceId = createId("src");
    const operationId = createId("op");

    try {
      const resp = await fetch("/api/clarify", {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schemaVersion: "1.0.0",
          operationId,
          baseRevisionId: revision.revisionId,
          mode: params.mode,
          author: params.authorType,
          targetIssueId: approved.includeContext ? params.issueId : undefined,
          sourceId,
          redactedClarificationText: approved.redactedText,
          category: revision.categoryOverride ?? revision.category,
          ...(approved.context ?? { existingClaims: [], openIssues: [] }),
        }),
      });

      const rawBody = await resp.text();
      if (controller.signal.aborted) return;
      let data: { ok?: boolean; message?: string; proposal?: ClarifyProposalResult } = {};
      try {
        data = JSON.parse(rawBody) as typeof data;
      } catch {
        setErrorMsg(
          "The review service returned an unexpected response. Your text is preserved — retry or click 'Save directly'."
        );
        return;
      }

      if (!resp.ok || !data.ok || !data.proposal) {
        setErrorMsg(data.message ?? "Could not check with AI. You can still save this answer directly.");
        return;
      }

      if (data.proposal.operationId !== operationId || data.proposal.baseRevisionId !== revision.revisionId) {
        setErrorMsg("This update belongs to an earlier review. Please check it again.");
        return;
      }
      const targetTitle = openIssues.find((i) => i.id === params.issueId)?.title;
      const newSource: SourceRecord = {
        id: sourceId,
        version: revision.sources.length + 1,
        type: params.authorType,
        label:
          params.mode === "scope_check"
            ? "Follow-up client message"
            : params.authorType === "client_clarification"
              ? `Client reply · ${targetTitle ?? "Clarification"}`
              : `Your note · ${targetTitle ?? "Decision"}`,
        originalText: approved.originalText,
        redactedText: approved.redactedText,
        redactionSegments: approved.segments,
        createdAt: new Date().toISOString(),
        linkedIssueId: params.issueId,
      };

      setPendingPreview({ proposal: data.proposal, newSource });
    } catch {
      if (!controller.signal.aborted) setErrorMsg("Network error. Click 'Save directly' below so your answer isn't lost.");
    } finally {
      if (!activeRequest.current || activeRequest.current === controller) {
        activeRequest.current = null;
        setLoading(false);
        setScopeLoading(false);
      }
    }
  };

  const commitPreview = () => {
    if (!pendingPreview) return;
    if (pendingPreview.proposal.baseRevisionId !== revision.revisionId) {
      setPendingPreview(null);
      setErrorMsg("The brief changed. Preview your answer again.");
      return;
    }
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
        className="card-surface p-4 transition-colors"
      >
        <div className="flex items-start gap-3">
          <input
            type="checkbox"
            id={`q-select-${issue.id}`}
            checked={isSelected}
            onChange={() => toggleSelectQuestion(issue.id)}
            aria-label={`Select question ${idx + 1}: ${issue.title}`}
            className="mt-1 h-4 w-4 cursor-pointer accent-[var(--forest)]"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-[var(--emerald)]">Q{idx + 1}</span>
              <span className="text-sm font-semibold text-[var(--ink)]">{issue.title}</span>
              {(() => {
                const badge = primaryPriorityBadge(issue);
                if (!badge) return null;
                return (
                  <span
                    className={
                      badge.isConflict
                        ? "rounded-full bg-[var(--danger-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--danger-ink)]"
                        : "rounded-full bg-[var(--surface-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted)]"
                    }
                  >
                    {badge.label}
                  </span>
                );
              })()}
            </div>

            <p className="mt-1.5 text-[15px] font-medium text-[var(--ink)]">{issue.question}</p>
            <p className="mt-1 text-xs text-[var(--muted)]">{issue.rationale}</p>

            <div className="mt-3 flex flex-wrap items-center gap-2">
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
                className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--forest)] px-3 text-xs font-semibold text-white hover:bg-[#195342]"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
                {isAnswering ? "Close" : "Record an answer"}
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
                onClick={() => onMarkNotApplicable(issue.id, "Not needed for this project")}
                className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg px-2 text-xs text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
              >
                <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Skip
              </button>
            </div>

            {isAnswering && (
              <div className="mt-3.5 space-y-3 rounded-xl border border-[var(--mist)] bg-[var(--canvas)] p-3.5">
                {issue.suggestedOptions.length > 0 && (
                  <div>
                    <span className="block text-xs font-medium text-[var(--muted)]">
                      Pick a quick option or type the client&apos;s answer below
                    </span>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {issue.suggestedOptions.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setAnswerText(opt)}
                          className="pressable min-h-8 cursor-pointer rounded-full border border-[var(--mist)] bg-[var(--surface)] px-3 py-1 text-xs font-medium text-[var(--ink)] hover:border-[var(--emerald)] hover:bg-[var(--success-bg)]/40"
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <fieldset className="m-0 border-0 p-0">
                  <legend className="mb-1.5 text-xs font-medium text-[var(--muted)]">
                    Who gave this answer?
                  </legend>
                  <div className="flex flex-wrap gap-2">
                    <label className="flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--mist)] bg-[var(--surface)] px-3 py-1 text-xs font-medium">
                      <input
                        type="radio"
                        name={`author-${issue.id}`}
                        checked={author === "client_clarification"}
                        onChange={() => setAuthor("client_clarification")}
                        className="accent-[var(--forest)]"
                      />
                      <UserCheck className="h-3.5 w-3.5 text-[var(--success)]" aria-hidden="true" />
                      Client reply (updates brief)
                    </label>
                    <label className="flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--mist)] bg-[var(--surface)] px-3 py-1 text-xs font-medium">
                      <input
                        type="radio"
                        name={`author-${issue.id}`}
                        checked={author === "user_decision"}
                        onChange={() => setAuthor("user_decision")}
                        className="accent-[var(--forest)]"
                      />
                      <User className="h-3.5 w-3.5 text-[var(--amber)]" aria-hidden="true" />
                      Your suggestion (awaiting client OK)
                    </label>
                  </div>
                </fieldset>

                <div>
                  <label htmlFor={`answer-input-${issue.id}`} className="mb-1 block text-xs font-medium text-[var(--ink)]">
                    Answer
                  </label>
                  <textarea
                    id={`answer-input-${issue.id}`}
                    rows={2}
                    value={answerText}
                    onChange={(e) => setAnswerText(e.target.value)}
                    placeholder="e.g., The four pages are Home, Menu, About, and Contact. Launch by 15 February 2027."
                    className="w-full rounded-lg border border-[var(--mist)] bg-[var(--surface)] p-2.5 text-sm text-[var(--ink)]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={loading || !answerText.trim()}
                    onClick={() =>
                      requestServerClarify({
                        mode: "answer",
                        text: answerText,
                        issueId: issue.id,
                        authorType: author,
                      })
                    }
                    className="pressable inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--forest)] px-3.5 text-xs font-semibold text-white hover:bg-[#195342] disabled:opacity-50"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    {loading ? "Checking update..." : "Preview brief update"}
                  </button>

                  <button
                    type="button"
                    disabled={loading || !answerText.trim()}
                    onClick={() => {
                      onApplyManual({ issueId: issue.id, answerText, author });
                      setAnsweringIssueId(null);
                      setAnswerText("");
                    }}
                    className="pressable inline-flex min-h-9 cursor-pointer items-center rounded-lg border border-[var(--mist)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] disabled:opacity-50"
                  >
                    Save as an unconfirmed note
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
      {(loading || scopeLoading) && <button type="button" onClick={() => activeRequest.current?.abort()}>Cancel check</button>}
      <PrivacyShieldDialog
        open={pendingPrivacyRequest !== null}
        originalText={pendingPrivacyRequest?.text ?? ""}
        title="Check your reply before sending"
        contextPreview={pendingPrivacyRequest?.context}
        manualLabel="Save directly without AI"
        showManualButton={Boolean(pendingPrivacyRequest?.issueId)}
        onCancel={() => setPendingPrivacyRequest(null)}
        onApprove={(approved) => {
          if (!pendingPrivacyRequest) return;
          void runServerClarify(pendingPrivacyRequest, approved);
        }}
        onManualReview={() => {
          if (pendingPrivacyRequest?.issueId) {
            onApplyManual({
              issueId: pendingPrivacyRequest.issueId,
              answerText: pendingPrivacyRequest.text,
              author: pendingPrivacyRequest.authorType,
            });
            setAnsweringIssueId(null);
            setAnswerText("");
          }
          setPendingPrivacyRequest(null);
        }}
      />

      {pendingPreview && (
        <div
          ref={previewRef}
          tabIndex={-1}
          className="rounded-2xl border-2 border-[var(--emerald)] bg-[var(--surface)] p-5 shadow-md"
        >
          <h3 className="heading-tight m-0 text-base font-semibold text-[var(--ink)]">
            Preview changes before applying
          </h3>
          <p className="mt-1 text-sm text-[var(--muted)]">{pendingPreview.proposal.summary}</p>

          <div className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
            <div className="rounded-xl bg-[var(--surface-subtle)] p-3">
              <div className="font-semibold text-[var(--ink)]">Will add to project brief</div>
              {pendingPreview.proposal.addedClaims.length === 0 ? (
                <p className="mt-1 text-[var(--muted)]">No new requirements added.</p>
              ) : (
                <ul className="mt-1 mb-0 list-disc space-y-1 pl-4">
                  {pendingPreview.proposal.addedClaims.map((c) => (
                    <li key={c.id}>
                      <strong>{c.statement}</strong> ({c.status})
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl bg-[var(--surface-subtle)] p-3">
              <div className="font-semibold text-[var(--ink)]">Impact on open questions</div>
              <p className="mt-1 text-[var(--muted)]">
                Questions resolved: <strong>{pendingPreview.proposal.resolvedIssueIds.length}</strong>
              </p>
              {pendingPreview.proposal.contradictedClaimIds.length > 0 && (
                <p className="mt-1 font-semibold text-[var(--danger-ink)]">
                  Conflicts with earlier detail(s) — flagged for review.
                </p>
              )}
              {pendingPreview.proposal.scopeAlert && (
                <p className="mt-1 font-semibold text-[var(--amber-ink)]">
                  Scope expansion detected — reply draft ready after applying.
                </p>
              )}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={commitPreview}
              className="pressable inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--forest)] px-4 text-xs font-semibold text-white hover:bg-[#195342]"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Apply to brief
            </button>
            <button
              type="button"
              onClick={() => setPendingPreview(null)}
              className="pressable inline-flex min-h-9 cursor-pointer items-center rounded-lg border border-[var(--mist)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="rounded-xl border border-[#efc9c7] bg-[var(--danger-bg)] p-3.5 text-xs text-[var(--danger-ink)]">
          {errorMsg}
        </div>
      )}

      {/* Client questions */}
      <section aria-labelledby="questions-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="questions-heading" className="heading-tight m-0 text-base font-semibold text-[var(--ink)]">
              Questions to ask your client ({openIssues.length})
            </h2>
            <p className="m-0 mt-0.5 text-xs text-[var(--muted)]">
              Copy the top three questions or select the ones you want to send.
            </p>
          </div>

          {openIssues.length > 0 && <CopyButton
            variant="primary"
            size="sm"
            label={selectedQuestionIds.size > 0 ? `Copy message (${selectedQuestionIds.size})` : "Copy questions for client"}
            getText={() => buildClientQuestionsMessage(revision.projectTitle, revision.issues, selectedQuestionIds)}
            onCopyFailed={onCopyFailed}
          />}
        </div>

        {openIssues.length === 0 ? (
          <div className="rounded-2xl border border-[var(--mist)] bg-[var(--success-bg)]/50 p-4 text-sm text-[var(--success-ink)]">
            All open questions are settled. Head to <strong>Project brief</strong> to edit and copy.
          </div>
        ) : (
          <ol className="m-0 list-none space-y-2.5 p-0">
            {visibleOpen.map((iss, idx) => renderIssueCard(iss, idx))}
          </ol>
        )}

        {openIssues.length > 3 && (
          <button
            type="button"
            onClick={() => setShowAllQuestions((v) => !v)}
            className="pressable inline-flex min-h-8 cursor-pointer items-center text-xs font-semibold text-[var(--emerald)] hover:underline"
          >
            {showAllQuestions
              ? "Show top 3 questions"
              : `Show ${openIssues.length - 3} more question${openIssues.length - 3 === 1 ? "" : "s"}`}
          </button>
        )}
      </section>

      {/* Scope changes (follow-up message review) */}
      <details className="card-surface p-4">
        <summary className="cursor-pointer font-semibold text-[var(--forest)]">Check a follow-up for extra work</summary>
      <section aria-labelledby="scope-changes-heading" className="mt-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 rounded-lg bg-[var(--amber-bg)] p-1.5 text-[var(--amber-ink)]">
              <ShieldAlert className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 id="scope-changes-heading" className="heading-tight m-0 text-sm font-semibold text-[var(--ink)]">
                Scope changes — check a follow-up message
              </h2>
              <p className="m-0 mt-0.5 text-xs text-[var(--muted)]">
                Did the client ask for extra features later? Paste their reply to spot added work and draft a polite response.
              </p>
            </div>
          </div>

          {suggestedFollowUpDemo && (
            <button
              type="button"
              onClick={() => setFollowUpText(suggestedFollowUpDemo)}
              className="pressable inline-flex min-h-8 cursor-pointer items-center rounded-lg border border-[var(--mist)] bg-[var(--surface-subtle)] px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--mist-soft)]"
            >
              Try sample follow-up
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
            placeholder="Paste a later client message (e.g., 'Also please add customer accounts, checkout, and an admin panel for the same budget.')"
            className="w-full rounded-xl border border-[var(--mist)] bg-[var(--canvas)] p-3 text-sm text-[var(--ink)]"
          />

          <button
            type="button"
            disabled={scopeLoading || !followUpText.trim()}
            onClick={() =>
              requestServerClarify({
                mode: "scope_check",
                text: followUpText,
                authorType: "client_clarification",
              })
            }
            className="pressable inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--forest)] px-3.5 text-xs font-semibold text-white hover:bg-[#195342] disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            {scopeLoading ? "Comparing with agreed scope..." : "Preview scope changes"}
          </button>
        </div>

        {revision.scopeAlerts.length > 0 && (
          <div className="mt-4 space-y-3 border-t border-[var(--mist-soft)] pt-4">
            {revision.scopeAlerts.map((alert) => (
              <div
                key={alert.id}
                className="rounded-xl border border-[#ebd3a7] bg-[var(--amber-bg)]/50 p-4 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--amber-ink)]">
                    <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                    {alert.severity === "major_expansion"
                      ? "Major scope addition detected"
                      : alert.severity === "conflict"
                        ? "Conflict with earlier scope"
                        : "Scope update detected"}
                  </span>
                  <CopyButton
                    size="sm"
                    variant="secondary"
                    label="Copy reply"
                    getText={() => alert.suggestedClientReply}
                    onCopyFailed={onCopyFailed}
                  />
                </div>

                <p className="mt-1.5 text-sm text-[var(--ink)]">{alert.summary}</p>

                {alert.addedItems.length > 0 && (
                  <ul className="mt-2 mb-0 list-disc space-y-0.5 pl-4 text-[var(--ink)]">
                    {alert.addedItems.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                )}

                {alert.affectedAreas.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {alert.affectedAreas.map((area) => (
                      <span
                        key={area}
                        className="rounded-full bg-[var(--surface)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--amber-ink)]"
                      >
                        Affects {area}
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-3 rounded-lg border border-[var(--mist)] bg-[var(--surface)] p-3">
                  <div className="mb-1 text-[11px] font-medium text-[var(--muted)]">
                    Suggested client reply (edit before sending — no prices assumed)
                  </div>
                  <p className="m-0 whitespace-pre-wrap text-xs leading-relaxed text-[var(--ink)]">
                    {alert.suggestedClientReply}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      </details>

      {resolvedIssues.length > 0 && (
        <section aria-label="Answered questions" className="space-y-2">
          <h3 className="text-xs font-semibold text-[var(--muted)]">
            Answered ({resolvedIssues.length})
          </h3>
          <ul className="m-0 list-none space-y-1.5 p-0 text-xs">
            {resolvedIssues.map((iss) => (
              <li
                key={iss.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--mist-soft)] bg-[var(--success-bg)]/40 px-3.5 py-2.5"
              >
                <span>
                  <strong className="text-[var(--success-ink)]">✓ {iss.title}</strong> — {iss.resolvedAnswer}
                </span>
                <span className="text-[11px] text-[var(--muted)]">
                  {iss.resolvedAuthor === "client_clarification" ? "Client reply" : "Your note"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
