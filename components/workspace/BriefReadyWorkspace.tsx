"use client";

import {
  AlertCircle,
  AlertOctagon,
  Check,
  CheckCircle2,
  CircleDashed,
  Edit3,
  Eye,
  FileUp,
  FolderOpen,
  Globe,
  HelpCircle,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Trash2,
  Undo2,
} from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { BriefEditorPanel } from "@/components/brief/BriefEditorPanel";
import { ReadinessCard } from "@/components/brief/ReadinessCard";
import { ClarificationPanel } from "@/components/clarify/ClarificationPanel";
import { PrivacyShieldDialog } from "@/components/input/PrivacyShieldDialog";
import { MobileSourceSheet } from "@/components/review/MobileSourceSheet";
import { SourcePane } from "@/components/review/SourcePane";
import { CopyButton } from "@/components/ui/CopyButton";
import type { ClarifyProposalResult } from "@/lib/ai/pipeline";
import { buildClientQuestionsMessage, isConfirmed, suggestedTitle } from "@/lib/analysis/composer";
import { computeReadiness } from "@/lib/analysis/readiness";
import { buildPrioritizedIssues } from "@/lib/analysis/scopeGap";
import { DEMO_PRESETS } from "@/lib/demo/presets";
import { DOMAIN_PROFILES } from "@/lib/profiles";
import {
  MAX_SOURCE_LENGTH,
  type ProjectCategory,
  type ProjectRevision,
  type RedactionSegment,
  type RequirementClaim,
  type SourceRecord,
} from "@/lib/schemas/briefready";
import {
  INITIAL_HISTORY_STATE,
  type WorkspaceHistoryState,
  addManualClaimToRevision,
  applyClarificationToRevision,
  applyManualClarificationToRevision,
  createManualRevision,
  editClaimInRevision,
  hydrateLocalOriginalSource,
  pushRevision,
  redoRevision,
  undoRevision,
} from "@/lib/state/revisionReducer";
import {
  type SavedProjectEntry,
  clearAllSavedProjects,
  deleteSavedProject,
  listSavedProjects,
  saveProjectLocally,
} from "@/lib/storage/indexedDb";
import { cn, createId } from "@/lib/utils";

type ActiveStage = "review" | "clarify" | "brief";
const sections = ["Confirmed", "Unclear", "Missing", "Optional", "Excluded"] as const;
type ClaimFilter = "All" | (typeof sections)[number];

function sectionFor(claim: RequirementClaim): ClaimFilter {
  if (claim.modality === "excluded") return "Excluded";
  if (claim.modality === "optional" || claim.modality === "conditional") return "Optional";
  if (claim.status === "missing") return "Missing";
  return isConfirmed(claim) ? "Confirmed" : "Unclear";
}

export function BriefReadyWorkspace() {
  const [draftText, setDraftText] = useState("");
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisStage, setAnalysisStage] = useState("");
  const [apiError, setApiError] = useState<{ message: string; allowManualFallback: boolean } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const activeOpRef = useRef<string | null>(null);

  const [history, setHistory] = useState<WorkspaceHistoryState>(INITIAL_HISTORY_STATE);
  const revision = history.present;

  const [activeStage, setActiveStage] = useState<ActiveStage>("review");
  const [claimFilter, setClaimFilter] = useState<ClaimFilter>("All");
  const [selectedClaimId, setSelectedClaimId] = useState<string | null>(null);
  const [mobileSourceOpen, setMobileSourceOpen] = useState(false);

  const [editingClaimId, setEditingClaimId] = useState<string | null>(null);
  const [editOwner, setEditOwner] = useState<RequirementClaim["actor"]>("unspecified");
  const [editLevel, setEditLevel] = useState<RequirementClaim["modality"]>("mandatory");
  const [editDraft, setEditDraft] = useState("");

  const [showAddClaim, setShowAddClaim] = useState(false);
  const [newClaimText, setNewClaimText] = useState("");
  const [newClaimQuote, setNewClaimQuote] = useState("");
  const [newClaimType, setNewClaimType] = useState<RequirementClaim["type"]>("deliverable");
  const [newClaimActor, setNewClaimActor] = useState<RequirementClaim["actor"]>("builder");
  const [newClaimModality, setNewClaimModality] = useState<RequirementClaim["modality"]>("mandatory");
  const [newClaimProvenance, setNewClaimProvenance] =
    useState<RequirementClaim["provenance"]>("original_client");

  // Opt-in local projects & opt-in autosave
  const [savedProjects, setSavedProjects] = useState<SavedProjectEntry[]>([]);
  const [showSavedDrawer, setShowSavedDrawer] = useState(false);
  const [autosaveEnabled, setAutosaveEnabled] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [tabOnly, setTabOnly] = useState(false);
  const [localReason, setLocalReason] = useState("");

  const [fallbackCopyText, setFallbackCopyText] = useState<string | null>(null);

  const inputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void listSavedProjects().then(setSavedProjects);
  }, []);

  const hasWork = Boolean(revision || draftText.trim());
  useEffect(() => {
    if (!hasWork) return;
    const guard = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [hasWork]);

  // Opt-in autosave only when user explicitly turns it on
  useEffect(() => {
    if (!autosaveEnabled || !revision) return;
    const t = setTimeout(() => {
      void saveProjectLocally(revision).then(async (storage) => {
        setTabOnly(storage === "tab");
        setSavedProjects(await listSavedProjects());
      });
    }, 600);
    return () => clearTimeout(t);
  }, [autosaveEnabled, revision]);

  const readiness = useMemo(() => (revision ? computeReadiness(revision) : null), [revision]);

  const activeClaim = useMemo(() => {
    if (!revision) return null;
    return revision.claims.find((c) => c.id === selectedClaimId) ?? revision.claims[0] ?? null;
  }, [revision, selectedClaimId]);

  const activeEvidence = useMemo(() => {
    if (!revision || !activeClaim) return null;
    const evId = activeClaim.evidenceIds[0];
    return evId ? revision.evidence[evId] ?? null : null;
  }, [revision, activeClaim]);

  const activePreset = useMemo(
    () => DEMO_PRESETS.find((p) => p.id === activePresetId) ?? null,
    [activePresetId]
  );

  const canReplaceDraft = () => !draftText.trim() || window.confirm("Replace the message you entered? Unsaved text will be lost.");
  const handleLoadFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 100_000) {
      setInputError("File is too large (max 100 KB). Paste the key section instead.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      if (content.length > MAX_SOURCE_LENGTH) {
        setInputError(`This file contains ${content.length} characters. Choose a section of up to ${MAX_SOURCE_LENGTH} characters to import.`);
        return;
      }
      if (!canReplaceDraft()) return;
      setDraftText(content);
      setInputError(null);
      setActivePresetId(null);
    };
    reader.onerror = () => setInputError("This file could not be read. Your current text is preserved.");
    reader.readAsText(file);
  };

  const openPrivacyModal = () => {
    if (!draftText.trim()) {
      setInputError("Paste a client message first, or pick an example below.");
      return;
    }
    if (draftText.length > MAX_SOURCE_LENGTH) {
      setInputError(`Request exceeds the ${MAX_SOURCE_LENGTH.toLocaleString()} character limit.`);
      return;
    }
    setInputError(null);
    setApiError(null);
    setShowPrivacyModal(true);
  };

  const openLocalReview = (text: string, reason: string) => {
    if (!text.trim()) {
      setInputError("Paste a client message first to start a manual review.");
      return;
    }
    const manualRev = createManualRevision(text);
    manualRev.projectTitle = suggestedTitle(manualRev);
    setLocalReason(reason);
    setHistory({ past: [], present: manualRev, future: [], activeOperationId: null });
    setSelectedClaimId(null);
    setActiveStage("review");
    setApiError(null);
    setShowPrivacyModal(false);
  };
  const startManualReview = () => openLocalReview(draftText, "Review the suggested phrases and confirm the ones your client agreed to.");

  const runAnalysis = async (approved: {
    originalText: string;
    redactedText: string;
    segments: RedactionSegment[];
  }) => {
    setShowPrivacyModal(false);
    setApiError(null);
    setIsAnalyzing(true);
    setAnalysisStage("Reading client request and extracting requirements...");

    const operationId = createId("op");
    const sourceId = createId("src");
    activeOpRef.current = operationId;

    const controller = new AbortController();
    abortRef.current = controller;

    const stageTimer = setTimeout(() => {
      if (activeOpRef.current === operationId) {
        setAnalysisStage("Checking each requirement against the original wording...");
      }
    }, 1800);

    try {
      const resp = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          schemaVersion: "1.0.0",
          operationId,
          sourceId,
          redactedText: approved.redactedText,
        }),
      });

      const rawBody = await resp.text();
      if (activeOpRef.current !== operationId) return;

      let data: { ok?: boolean; message?: string; allowManualFallback?: boolean; revision?: ProjectRevision } = {};
      try {
        data = JSON.parse(rawBody) as typeof data;
      } catch {
        openLocalReview(approved.originalText, "The review service was unavailable. These suggestions were found on your device.");
        return;
      }

      if (!resp.ok || !data.ok || !data.revision) {
        if (data.allowManualFallback !== false && (resp.status === 429 || resp.status >= 500)) {
          openLocalReview(approved.originalText, "AI review was unavailable. These suggestions were found on your device.");
          return;
        }
        setApiError({
          message: data.message ?? "Review could not complete right now. Your text is safe.",
          allowManualFallback: data.allowManualFallback !== false,
        });
        return;
      }

      const hydrated = hydrateLocalOriginalSource(
        data.revision,
        approved.originalText,
        approved.segments
      );

      setHistory({
        past: [],
        present: { ...hydrated, projectTitle: suggestedTitle(hydrated) },
        future: [],
        activeOperationId: operationId,
      });
      setSelectedClaimId(hydrated.claims[0]?.id ?? null);
      setActiveStage("review");
    } catch (err) {
      if ((err as Error)?.name === "AbortError") {
        setAnalysisStage("");
        return;
      }
      if (activeOpRef.current === operationId) {
        openLocalReview(approved.originalText, "The review service could not be reached. These suggestions were found on your device.");
      }
    } finally {
      clearTimeout(stageTimer);
      if (activeOpRef.current === operationId) {
        setIsAnalyzing(false);
        setAnalysisStage("");
      }
    }
  };

  const cancelAnalysis = () => {
    activeOpRef.current = null;
    abortRef.current?.abort();
    setIsAnalyzing(false);
    setAnalysisStage("");
  };

  const updateCurrentRevision = (updater: (rev: ProjectRevision) => ProjectRevision) => {
    setHistory((prev) => {
      if (!prev.present) return prev;
      const next = updater(prev.present);
      return next === prev.present ? prev : pushRevision(prev, { ...next, revisionId: createId("rev"), parentRevisionId: prev.present.revisionId });
    });
  };

  const handleCategoryChange = (nextCategory: ProjectCategory) => {
    updateCurrentRevision((rev) => {
      const baseText = rev.sources.map((s) => s.originalText).join("\n");
      const openContradictions = rev.issues
        .filter((i) => i.kind === "contradiction" && i.state === "open")
        .map((i) => ({
          claimIdA: i.participatingClaimIds[0],
          claimIdB: i.participatingClaimIds[1],
          explanation: i.rationale,
          suggestedQuestion: i.question,
        }));
      const preservedResolved = rev.issues.filter((i) => i.state !== "open");
      const regeneratedOpen = buildPrioritizedIssues({
        category: nextCategory,
        sourceText: baseText,
        claims: rev.claims,
        evidence: rev.evidence,
        extractedContradictions: openContradictions,
        extractedGaps: [],
      });

      return {
        ...rev,
        revisionId: `rev-${Number(rev.revisionId.replace("rev-", "") || 1) + 1}`,
        parentRevisionId: rev.revisionId,
        categoryOverride: nextCategory,
        issues: [...regeneratedOpen.filter(issue => !preservedResolved.some(saved => saved.question === issue.question))
            .map(issue => ({ ...issue, id: createId("ISS") })), ...preservedResolved],
        changeSummary: `Switched project type to ${DOMAIN_PROFILES[nextCategory].label}`,
        createdAt: new Date().toISOString(),
      };
    });
  };

  const handleSelectOccurrence = (evidenceId: string, start: number, end: number) => {
    updateCurrentRevision((rev) => {
      const ev = rev.evidence[evidenceId];
      if (!ev) return rev;
      return {
        ...rev,
        evidence: {
          ...rev.evidence,
          [evidenceId]: { ...ev, start, end, occurrenceState: "disambiguated" },
        },
        claims: rev.claims.map(claim => claim.evidenceIds.includes(evidenceId)
          ? { ...claim, status: "unclear", verificationState: "stale_after_edit" } : claim),
        changeSummary: "Updated highlighted source phrase",
      };
    });
  };

  const handleSaveLocally = async () => {
    if (!revision) return;
    const storage = await saveProjectLocally(revision);
    setAutosaveEnabled(true);
    setTabOnly(storage === "tab");
    setSavedProjects(await listSavedProjects());
    setSaveFeedback(storage === "tab" ? "Saved in this tab" : "Saved on device");
    setTimeout(() => setSaveFeedback(null), 2200);
  };

  const missing = revision?.issues.filter(issue => issue.state === "open" && issue.kind === "missing_decision") ?? [];
  const openQuestions = revision?.issues.filter(issue => issue.state === "open") ?? [];

  const presetIcon = (kind: "website" | "store" | "mobile") => {
    if (kind === "website") return <Globe className="h-4 w-4 text-[var(--emerald)]" aria-hidden="true" />;
    if (kind === "store") return <ShoppingBag className="h-4 w-4 text-[var(--emerald)]" aria-hidden="true" />;
    return <Smartphone className="h-4 w-4 text-[var(--emerald)]" aria-hidden="true" />;
  };

  return (
    <div className="space-y-6">
      <PrivacyShieldDialog
        open={showPrivacyModal}
        originalText={draftText}
        onCancel={() => setShowPrivacyModal(false)}
        onApprove={runAnalysis}
        onManualReview={startManualReview}
      />

      {fallbackCopyText && (
        <div
          role="alert"
          className="rounded-xl border border-[#ebd3a7] bg-[var(--amber-bg)] p-4 text-xs text-[var(--amber-ink)]"
        >
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <strong>Your browser blocked clipboard access — copy directly from below:</strong>
            <button
              type="button"
              onClick={() => setFallbackCopyText(null)}
              className="cursor-pointer font-semibold underline"
            >
              Dismiss
            </button>
          </div>
          <textarea
            readOnly
            rows={5}
            value={fallbackCopyText}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full rounded-lg border border-[var(--mist)] bg-[var(--surface)] p-2.5 font-mono text-xs text-[var(--ink)]"
          />
        </div>
      )}

      {/* =================================================================== */}
      {/* HOME INTAKE SCREEN — Calm, immediately usable, zero jargon          */}
      {/* =================================================================== */}
      {!revision && (
        <div className="mx-auto max-w-3xl space-y-7 pt-2 sm:pt-4">
          <div className="space-y-2.5 text-center">

            <h1 className="font-display m-0 text-balance text-4xl font-semibold text-[var(--forest)] sm:text-[2.85rem]">
              Turn a client message into a project brief.
            </h1>
            <p className="mx-auto max-w-xl text-sm text-[var(--muted)] sm:text-base">
              See what’s agreed, what’s missing and what to ask before you quote.
            </p>
          </div>

          <section aria-label="Client request intake" className="card-surface p-5 sm:p-6">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <label htmlFor={inputId} className="text-sm font-semibold text-[var(--ink)]">
                Client request
              </label>

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  aria-label="Import client request from a text file"
                  accept=".txt,.md,text/plain,text/markdown"
                  hidden
                  onChange={(e) => handleLoadFile(e.target.files?.[0])}
                />
                <button
                  type="button"
                  disabled={isAnalyzing}
                  onClick={() => fileInputRef.current?.click()}
                  className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--mist)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
                >
                  <FileUp className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden="true" />
                  Import file
                </button>

                {savedProjects.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowSavedDrawer((v) => !v)}
                    aria-expanded={showSavedDrawer}
                    className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--mist)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
                  >
                    <FolderOpen className="h-3.5 w-3.5 text-[var(--emerald)]" aria-hidden="true" />
                    My projects ({savedProjects.length})
                  </button>
                )}
              </div>
            </div>

            <textarea
              id={inputId}
              rows={4}
              disabled={isAnalyzing}
              value={draftText}
              onChange={(e) => {
                setActivePresetId(null);
                setDraftText(e.target.value);
                if (inputError) setInputError(null);
              }}
              aria-describedby="intake-privacy-note"
              placeholder="Paste a client email, WhatsApp message or meeting notes here..."
              className="w-full rounded-xl border border-[var(--mist)] bg-[var(--canvas)] p-3.5 text-[15px] leading-relaxed text-[var(--ink)] placeholder:text-[var(--muted)]/65 focus:bg-[var(--surface)]"
            />

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
              <span id="intake-privacy-note" className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--emerald)]" aria-hidden="true" />
                You’ll see what goes to Gemini before sending.
              </span>
              {draftText.length > 0 && (
                <span className="font-mono text-[11px]">
                  {draftText.length.toLocaleString()} / {MAX_SOURCE_LENGTH.toLocaleString()}
                </span>
              )}
            </div>

            {inputError && (
              <p role="alert" className="mt-2 text-xs font-medium text-[var(--danger-ink)]">
                {inputError}
              </p>
            )}

            {apiError && (
              <div
                role="alert"
                className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#efc9c7] bg-[var(--danger-bg)] p-3.5 text-xs text-[var(--danger-ink)]"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{apiError.message}</span>
                </div>
                {apiError.allowManualFallback && (
                  <button
                    type="button"
                    onClick={startManualReview}
                    className="pressable shrink-0 cursor-pointer rounded-lg bg-[var(--surface)] px-3 py-1.5 font-semibold text-[var(--ink)] ring-1 ring-[var(--mist)] hover:bg-[var(--surface-subtle)]"
                  >
                    Review manually
                  </button>
                )}
              </div>
            )}

            {isAnalyzing && (
              <div className="mt-4 space-y-2 rounded-xl border border-[var(--mist)] bg-[var(--surface-subtle)] p-3.5">
                <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--ink)]">
                  <span>{analysisStage}</span>
                  <button
                    type="button"
                    onClick={cancelAnalysis}
                    className="pressable cursor-pointer rounded-md border border-[var(--mist)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--muted)] hover:text-[var(--danger-ink)]"
                  >
                    Cancel
                  </button>
                </div>
                <progress
                  aria-label="Reviewing project request"
                  className="h-1.5 w-full overflow-hidden rounded-full accent-[var(--emerald)]"
                />
              </div>
            )}

            <div className="mt-5 flex flex-col items-center gap-2.5 sm:flex-row sm:justify-between">
              <div className="flex w-full flex-col items-center gap-2.5 sm:w-auto sm:flex-row">
                <button
                  type="button"
                  disabled={isAnalyzing}
                  onClick={openPrivacyModal}
                  className="pressable inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--forest)] px-5 text-sm font-semibold text-white shadow-xs hover:bg-[#195342] disabled:opacity-50 sm:w-auto"
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  {isAnalyzing ? "Reviewing..." : "Create project brief"}
                </button>

                <button
                  type="button"
                  disabled={isAnalyzing}
                  onClick={startManualReview}
                  className="pressable inline-flex min-h-9 cursor-pointer items-center px-2 text-xs font-medium text-[var(--muted)] hover:text-[var(--ink)] disabled:opacity-50"
                >
                  Review privately without AI
                </button>
              </div>

              {draftText.length > 0 && !isAnalyzing && (
                <button
                  type="button"
                  onClick={() => {
                    if (!canReplaceDraft()) return;
                    setDraftText("");
                    setActivePresetId(null);
                    setApiError(null);
                  }}
                  className="pressable inline-flex min-h-8 cursor-pointer items-center text-xs text-[var(--muted)] hover:text-[var(--ink)]"
                >
                  Clear
                </button>
              )}
            </div>
          </section>

          <fieldset disabled={isAnalyzing} className="min-w-0 space-y-6">
          {/* Saved local projects drawer */}
          {showSavedDrawer && savedProjects.length > 0 && (
            <section aria-label="My saved projects" className="card-surface p-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="m-0 text-sm font-semibold text-[var(--ink)]">
                  My projects (saved on this device)
                </h2>
                <button
                  type="button"
                  onClick={async () => {
                    if (window.confirm("Remove all saved BriefReady projects from this browser?")) {
                      await clearAllSavedProjects();
                      setSavedProjects(await listSavedProjects());
                      setShowSavedDrawer(false);
                    }
                  }}
                  className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg px-2 text-xs font-medium text-[var(--danger-ink)] hover:bg-[var(--danger-bg)]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear all
                </button>
              </div>
              <ul className="m-0 list-none space-y-2 p-0">
                {savedProjects.map((entry) => (
                  <li
                    key={entry.projectId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--mist-soft)] bg-[var(--canvas)] px-3.5 py-2.5 text-sm"
                  >
                    <div>
                      <div className="font-semibold text-[var(--ink)]">{entry.title}</div>
                      <div className="text-xs text-[var(--muted)]">
                        Updated {new Date(entry.updatedAt).toLocaleString()}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (!canReplaceDraft()) return;
                          setLocalReason("");
                          setHistory({
                            past: [],
                            present: entry.revision,
                            future: [],
                            activeOperationId: null,
                          });
                          setSelectedClaimId(entry.revision.claims[0]?.id ?? null);
                          setShowSavedDrawer(false);
                        }}
                        className="pressable inline-flex min-h-8 cursor-pointer items-center rounded-lg bg-[var(--forest)] px-3 text-xs font-semibold text-white"
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${entry.title}`}
                        onClick={async () => {
                          if (!window.confirm(`Delete the saved draft “${entry.title}” from this browser?`)) return;
                          await deleteSavedProject(entry.projectId);
                          setSavedProjects(await listSavedProjects());
                        }}
                        className="pressable inline-flex min-h-8 min-w-8 cursor-pointer items-center justify-center rounded-lg border border-[var(--mist)] text-[var(--muted)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger-ink)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="grid gap-3 rounded-2xl border border-[var(--mist)] bg-[var(--surface)] p-4 text-sm sm:grid-cols-2">
            <div><strong className="text-[var(--muted)]">Client message</strong>
              <p className="mt-2 font-display text-xl text-[var(--forest)]">“Build a modern website quickly.”</p>
            </div>
            <div className="space-y-1"><strong className="text-[var(--forest)]">Example brief</strong>
              <p>Website requested. Style and deadline need clarification.</p>
              <p className="text-[var(--muted)]">Ask which pages to include and when the site should go live.</p>
            </div>
          </div>

          {/* Explore an example — clean, realistic project types */}
          <section aria-labelledby="examples-heading" className="space-y-3">
            <h2 id="examples-heading" className="m-0 text-xs font-semibold text-[var(--muted)]">
              Explore an example
            </h2>
            <button type="button" className="pressable text-sm font-semibold text-[var(--forest)] underline"
              onClick={() => {
                if (!canReplaceDraft()) return;
                const sample = DEMO_PRESETS[0]!;
                setActivePresetId(sample.id);
                openLocalReview(sample.requestText, "Sample walkthrough · Suggestions generated on this device.");
              }}>Open sample walkthrough without AI</button>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {DEMO_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    if (!canReplaceDraft()) return;
                    setDraftText(preset.requestText);
                    setActivePresetId(preset.id);
                    setInputError(null);
                    setApiError(null);
                  }}
                  className={cn(
                    "pressable flex cursor-pointer flex-col items-start rounded-2xl border p-4 text-left transition-all",
                    activePresetId === preset.id
                      ? "border-[var(--emerald)] bg-[var(--success-bg)]/40 shadow-xs"
                      : "border-[var(--mist)] bg-[var(--surface)] hover:border-[var(--emerald)]/60 hover:shadow-xs"
                  )}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--surface-subtle)]">
                      {presetIcon(preset.icon)}
                    </span>
                    <span className="text-xs font-medium text-[var(--emerald)]">Use request →</span>
                  </div>
                  <span className="mt-3 text-sm font-semibold text-[var(--ink)]">{preset.label}</span>
                  <span className="mt-1 text-xs leading-relaxed text-[var(--muted)]">{preset.subtitle}</span>
                </button>
              ))}
            </div>
          </section>
          </fieldset>
        </div>
      )}

      {/* =================================================================== */}
      {/* 3-STAGE RESULTS WORKSPACE: 1. Review -> 2. Clarify -> 3. Final brief */}
      {/* =================================================================== */}
      {revision && readiness && (
        <div className="space-y-5">
          <MobileSourceSheet
            open={mobileSourceOpen}
            sources={revision.sources}
            activeClaim={activeClaim}
            activeEvidence={activeEvidence}
            onClose={() => setMobileSourceOpen(false)}
            onSelectOccurrence={handleSelectOccurrence}
          />

          {/* Clean top project header bar */}
          <div className="no-print card-surface flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="heading-tight m-0 truncate text-lg font-semibold text-[var(--ink)] sm:text-xl">
                  {revision.projectTitle}
                </h1>
                {revision.metadata?.mode === "manual" && (
                  <span className="rounded-full bg-[var(--neutral-bg)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--neutral-ink)]">
                    Manual mode
                  </span>
                )}
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
                <label htmlFor="category-override" className="visually-hidden">
                  Project type
                </label>
                <select
                  id="category-override"
                  value={revision.categoryOverride ?? revision.category}
                  onChange={(e) => handleCategoryChange(e.target.value as ProjectCategory)}
                  className="rounded-md border border-[var(--mist)] bg-[var(--canvas)] px-2 py-0.5 text-xs font-medium text-[var(--ink)]"
                >
                  {Object.values(DOMAIN_PROFILES).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>

              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={history.past.length === 0}
                onClick={() => setHistory(undoRevision)}
                aria-label="Undo last change"
                className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg border border-[var(--mist)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] disabled:opacity-40"
              >
                <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                Undo
              </button>

              <button
                type="button"
                disabled={history.future.length === 0}
                onClick={() => setHistory(redoRevision)}
                aria-label="Redo change"
                className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg border border-[var(--mist)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] disabled:opacity-40"
              >
                <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
                Redo
              </button>

              <button
                type="button"
                onClick={handleSaveLocally}
                className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--mist)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
              >
                <Save className="h-3.5 w-3.5 text-[var(--emerald)]" aria-hidden="true" />
                {saveFeedback ?? (autosaveEnabled ? "Autosaving" : "Save draft")}
              </button>

              <button
                type="button"
                onClick={async () => {
                  if (!window.confirm("Start a new project? Any unsaved work in this review will be lost.")) return;
                  if (autosaveEnabled) await handleSaveLocally();
                  setHistory(INITIAL_HISTORY_STATE);
                  setDraftText("");
                  setActivePresetId(null);
                  setClaimFilter("All");
                  setEditingClaimId(null);
                  setShowAddClaim(false);
                  setNewClaimText("");
                  setNewClaimQuote("");
                  setFallbackCopyText(null);
                  setActiveStage("review");
                  setSelectedClaimId(null);
                  setApiError(null);
                  setAutosaveEnabled(false);
                  setTabOnly(false);
                  setSaveFeedback(null);
                  setLocalReason("");
                }}
                className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                New project
              </button>
            </div>
          </div>

          {tabOnly && <p role="status" className="no-print">Persistent storage is unavailable. This draft stays in this tab until you reload or close it. Export a copy to keep it.</p>}
          {revision.metadata?.mode === "ai_partial" && <p role="status" className="no-print text-sm">Some items could not be verified. Check the unclear items before quoting.</p>}
          {revision.metadata?.mode === "ai_unverified" && <p role="status" className="no-print text-sm">AI suggestions need your review. Verification was unavailable.</p>}
          {localReason && revision.metadata?.mode === "manual" && <p role="status" className="no-print">{localReason}</p>}
          {/* 3-Stage Stepper Bar: 1. Review -> 2. Clarify -> 3. Final brief */}
          <div className="no-print flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Project review stages"
              className="grid w-full min-w-0 grid-cols-3 gap-1 rounded-xl border border-[var(--mist)] bg-[var(--surface-subtle)] p-1 sm:max-w-xl"
            >
              {(
                [
                  { id: "review", label: "Requirements" },
                  { id: "clarify", label: "Client questions" },
                  { id: "brief", label: "Project brief" },

                ] as const
              ).map((tab) => {
                const selected = activeStage === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    id={`stage-${tab.id}`}
                    aria-controls={selected ? "stage-panel" : undefined}
                    tabIndex={selected ? 0 : -1}
                    onKeyDown={(event) => {
                      const tabs = Array.from(event.currentTarget.parentElement!.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
                      const index = tabs.indexOf(event.currentTarget);
                      const next = { ArrowLeft: (index + tabs.length - 1) % tabs.length, ArrowRight: (index + 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
                      if (next === undefined) return;
                      event.preventDefault();
                      tabs[next]?.focus();
                      tabs[next]?.click();
                    }}
                    aria-selected={selected}
                    onClick={() => setActiveStage(tab.id)}
                    className={cn(
                      "relative flex flex-1 cursor-pointer items-center justify-center min-w-0 rounded-lg px-0.5 py-2 text-[11px] font-semibold transition-colors sm:text-sm",
                      selected ? "text-[var(--forest)]" : "text-[var(--muted)] hover:text-[var(--ink)]"
                    )}
                  >
                    {selected && (
                      <motion.span
                        layoutId="active-stage-pill"
                        transition={{ type: "spring", bounce: 0, duration: 0.3 }}
                        className="absolute inset-0 rounded-lg bg-[var(--surface)] shadow-xs ring-1 ring-[var(--mist-soft)]"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>

                  </button>
                );
              })}
            </div>

            {activeStage === "review" && openQuestions.length > 0 && (
              <CopyButton variant="primary" size="sm" label="Copy questions for client"
                getText={() => buildClientQuestionsMessage(revision.projectTitle, revision.issues)}
                onCopyFailed={setFallbackCopyText} />
            )}

          </div>

          {/* Two-column Desktop Layout (Original message left, active stage right) */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 print:block">
            <aside
              aria-label="Original source and evidence"
              className={activeStage === "brief" ? "hidden" : "no-print hidden lg:col-span-5 lg:block"}
            >
              <div className="sticky top-20 max-h-[calc(100dvh-6rem)] overflow-y-auto pr-1">
                <SourcePane
                  sources={revision.sources}
                  activeClaim={activeClaim}
                  activeEvidence={activeEvidence}
                  onSelectOccurrence={handleSelectOccurrence}
                />
              </div>
            </aside>

            <div role="tabpanel" id="stage-panel" aria-labelledby={`stage-${activeStage}`} className={cn("min-w-0 space-y-4 print:w-full", activeStage === "brief" ? "lg:col-span-10 lg:col-start-2" : "lg:col-span-7")}>
              {activeStage === "review" && readiness.contradictionCount > 0 &&
                <p role="alert" className="rounded-xl bg-[var(--danger-bg)] p-3 text-sm text-[var(--danger-ink)]">Conflicting instructions need a client decision before you quote.</p>}

              {/* STAGE 1: REVIEW */}
              {activeStage === "review" && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter requirements">
                      {(["All", ...sections] as const).map(filter => (

                        <button
                          key={filter}
                          type="button"
                          aria-pressed={claimFilter === filter}
                          onClick={() => setClaimFilter(filter)}
                          className={cn(
                            "pressable min-h-8 cursor-pointer rounded-full border px-3 text-xs font-medium",
                            claimFilter === filter
                              ? "border-[var(--forest)] bg-[var(--forest)] text-white"
                              : "border-[var(--mist)] bg-[var(--surface)] text-[var(--muted)] hover:bg-[var(--surface-subtle)]"
                          )}
                        >
                          {filter}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowAddClaim((v) => !v)}
                      className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg border border-[var(--mist)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Add item
                    </button>
                  </div>

                  {showAddClaim && (
                    <div className="card-surface space-y-3 border-[var(--emerald)] p-4">
                      <h3 className="m-0 text-sm font-semibold text-[var(--ink)]">Add a requirement</h3>
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <div>
                          <label htmlFor="new-claim-stmt" className="mb-1 block text-xs font-medium text-[var(--muted)]">
                            Requirement statement
                          </label>
                          <input
                            id="new-claim-stmt"
                            type="text"
                            value={newClaimText}
                            onChange={(e) => setNewClaimText(e.target.value)}
                            placeholder="e.g., Deliver 4 responsive pages"
                            className="min-h-9 w-full rounded-lg border border-[var(--mist)] bg-[var(--canvas)] px-3 text-sm"
                          />
                        </div>
                        <div>
                          <label htmlFor="new-claim-quote" className="mb-1 block text-xs font-medium text-[var(--muted)]">
                            Exact phrase from message (optional)
                          </label>
                          <input
                            id="new-claim-quote"
                            type="text"
                            value={newClaimQuote}
                            onChange={(e) => setNewClaimQuote(e.target.value)}
                            placeholder="Paste exact words to highlight"
                            className="min-h-9 w-full rounded-lg border border-[var(--mist)] bg-[var(--canvas)] px-3 text-sm"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <select
                          aria-label="Category"
                          value={newClaimType}
                          onChange={(e) => setNewClaimType(e.target.value as RequirementClaim["type"])}
                          className="min-h-8 rounded-lg border border-[var(--mist)] bg-[var(--surface)] px-2 text-xs"
                        >
                          <option value="deliverable">Deliverable</option>
                          <option value="functional">Feature</option>
                          <option value="timeline">Timeline</option>
                          <option value="budget">Budget</option>
                          <option value="responsibility">Responsibility</option>
                          <option value="acceptance">Acceptance</option>
                        </select>
                        <select
                          aria-label="Owner"
                          value={newClaimActor}
                          onChange={(e) => setNewClaimActor(e.target.value as RequirementClaim["actor"])}
                          className="min-h-8 rounded-lg border border-[var(--mist)] bg-[var(--surface)] px-2 text-xs"
                        >
                          <option value="builder">Your team</option>
                          <option value="client">Client provides</option>
                          <option value="third_party">Third party</option>
                          <option value="shared">Shared</option>
                        </select>
                        <select
                          aria-label="Commitment level"
                          value={newClaimModality}
                          onChange={(e) => setNewClaimModality(e.target.value as RequirementClaim["modality"])}
                          className="min-h-8 rounded-lg border border-[var(--mist)] bg-[var(--surface)] px-2 text-xs"
                        >
                          <option value="mandatory">Required</option>
                          <option value="optional">Optional</option>
                          <option value="conditional">Conditional</option>
                          <option value="excluded">Out of scope</option>
                        </select>
                        <select
                          aria-label="Source"
                          value={newClaimProvenance}
                          onChange={(e) =>
                            setNewClaimProvenance(e.target.value as RequirementClaim["provenance"])
                          }
                          className="min-h-8 rounded-lg border border-[var(--mist)] bg-[var(--surface)] px-2 text-xs"
                        >
                          <option value="original_client">From client message</option>
                          <option value="client_clarification">Client reply</option>
                          <option value="user_decision">Your suggestion</option>
                        </select>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={!newClaimText.trim()}
                          onClick={() => {
                            updateCurrentRevision((rev) =>
                              addManualClaimToRevision(rev, {
                                statement: newClaimText,
                                quote: newClaimQuote,
                                type: newClaimType,
                                actor: newClaimActor,
                                modality: newClaimModality,
                                provenance: newClaimProvenance,
                              })
                            );
                            setNewClaimText("");
                            setNewClaimQuote("");
                            setShowAddClaim(false);
                          }}
                          className="pressable inline-flex min-h-8 cursor-pointer items-center rounded-lg bg-[var(--forest)] px-3.5 text-xs font-semibold text-white disabled:opacity-50"
                        >
                          Add requirement
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowAddClaim(false)}
                          className="pressable inline-flex min-h-8 cursor-pointer items-center rounded-lg border border-[var(--mist)] px-3 text-xs"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {sections.map(section => {
                    if (claimFilter !== "All" && claimFilter !== section) return null;
                    const items = revision.claims.filter(claim => sectionFor(claim) === section);
                    const questions = section === "Missing" ? missing : [];
                    if (!items.length && (section === "Optional" || section === "Excluded") && claimFilter === "All") return null;
                    return (
                    <section key={section} className="space-y-2 pt-2">
                      <h2 className="font-display text-xl text-[var(--forest)]">{section}</h2>
                      {items.length + questions.length === 0 && (
                        <p className="text-sm text-[var(--muted)]">{section === "Confirmed" ? "Confirm an item to include it in your brief." : "No items here."}</p>
                      )}
                      {questions.length > 0 && <ul className="space-y-2 rounded-xl bg-[var(--surface)] p-4 text-sm">
                        {questions.map(issue => <li key={issue.id}>{issue.question}</li>)}
                      </ul>}
                      <ul className="m-0 list-none space-y-2.5 p-0">
                      {items.map((claim) => {

                        const isSelected = activeClaim?.id === claim.id;
                        const ev = claim.evidenceIds[0] ? revision.evidence[claim.evidenceIds[0]] : null;
                        const isEditing = editingClaimId === claim.id;

                        const statusBadge =
                          claim.verificationState === "contradicted"
                            ? {
                                label: "Conflict",
                                icon: <AlertOctagon className="h-3.5 w-3.5" aria-hidden="true" />,
                                cls: "bg-[var(--danger-bg)] text-[var(--danger-ink)]",
                              }
                            : claim.modality === "excluded"
                              ? {
                                  label: "Excluded",
                                  icon: <CircleDashed className="h-3.5 w-3.5" aria-hidden="true" />,
                                  cls: "bg-[var(--neutral-bg)] text-[var(--neutral-ink)]",
                                }
                              : isConfirmed(claim)
                                ? {
                                    label: "Confirmed",
                                    icon: <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />,
                                    cls: "bg-[var(--success-bg)] text-[var(--success-ink)]",
                                  }
                                : {
                                    label: "Unclear",
                                    icon: <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />,
                                    cls: "bg-[var(--amber-bg)] text-[var(--amber-ink)]",
                                  };

                        return (
                          <li
                            key={claim.id}
                            className={cn(
                              "rounded-2xl border p-4 transition-all",
                              isSelected
                                ? "border-[var(--emerald)] bg-[var(--surface)] shadow-sm ring-1 ring-[var(--emerald)]/20"
                                : "border-[var(--mist)] bg-[var(--surface)] hover:border-[var(--emerald)]/50"
                            )}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedClaimId(claim.id);
                                  if (window.matchMedia("(max-width: 1023px)").matches) setMobileSourceOpen(true);
                                }}
                                className="flex min-w-0 flex-1 cursor-pointer flex-col items-start text-left [overflow-wrap:anywhere]"
                              >
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusBadge.cls}`}
                                  >
                                    {statusBadge.icon}
                                    {statusBadge.label}
                                  </span>
                                  {claim.modality !== "mandatory" && claim.modality !== "excluded" && (
                                    <span className="rounded-full bg-[var(--amber-bg)] px-2 py-0.5 text-[11px] font-medium capitalize text-[var(--amber-ink)]">
                                      {claim.modality}
                                    </span>
                                  )}
                                  {claim.actor !== "unspecified" && (
                                    <span className="rounded-full bg-[var(--surface-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted)]">
                                      {{client: "Client", third_party: "Third party", builder: "Builder", shared: "Shared"}[claim.actor]}
                                    </span>
                                  )}
                                  {claim.provenance === "client_clarification" && (
                                    <span className="rounded-full bg-[var(--success-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--success-ink)]">
                                      From client reply
                                    </span>
                                  )}
                                  {claim.provenance === "user_decision" && (
                                    <span className="rounded-full bg-[var(--amber-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--amber-ink)]">
                                      Your suggestion
                                    </span>
                                  )}
                                </div>

                                <p className="mt-2 mb-0 text-[15px] font-semibold text-[var(--ink)]">
                                  {claim.statement}
                                </p>

                                <p className="mt-1 mb-0 text-xs text-[var(--muted)]">
                                    {ev && ev.occurrenceState !== "not_found" && <span>“{ev.quote}” · </span>}
                                    {({
                                      exact_and_supported: "AI checked against source", exact_only_unverified: revision.metadata?.mode === "manual" ? "Local suggestion" : "Quote matched · meaning unchecked",
                                      insufficient_support: "Insufficient evidence", contradicted: "Conflicting evidence",
                                      verifier_unavailable: "Verification unavailable", stale_after_edit: "Edited · check again",
                                      manually_attested: claim.provenance === "user_decision" ? "Pending client confirmation" : "Human reviewed"
                                    }[claim.verificationState])}
                                  </p>

                                {claim.ambiguityReason && (
                                  <p className="mt-1.5 mb-0 text-xs text-[var(--amber-ink)]">{claim.ambiguityReason}</p>
                                )}
                              </button>

                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedClaimId(claim.id);
                                    setMobileSourceOpen(true);
                                  }}
                                  className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg border border-[var(--mist)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)] lg:hidden"
                                >
                                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                  Show source
                                </button>

                                <button
                                  type="button"
                                  aria-label={`Edit requirement: ${claim.statement}`}
                                  onClick={() => {
                                    setEditingClaimId(isEditing ? null : claim.id);
                                    setEditDraft(claim.statement);
                                    setEditOwner(claim.actor);
                                    setEditLevel(claim.modality);
                                  }}
                                  className="pressable inline-flex min-h-8 min-w-8 cursor-pointer items-center justify-center rounded-lg border border-[var(--mist-soft)] bg-[var(--surface)] text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
                                >
                                  <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>

                                {!isConfirmed(claim) &&
                                  claim.contradictionIds.length === 0 && claim.verificationState !== "contradicted" &&
                                  claim.provenance !== "user_decision" && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateCurrentRevision((rev) =>
                                          editClaimInRevision(rev, claim.id, {
                                            status: "confirmed",
                                            attestManually: true,
                                          })
                                        )
                                      }
                                      className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg border border-[var(--mist)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--success-ink)] hover:bg-[var(--success-bg)]/50"
                                    >
                                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                      {["optional", "conditional"].includes(claim.modality) ? "Keep as idea" : "Confirm"}
                                    </button>
                                  )}
                              </div>
                            </div>

                            {isEditing && (
                              <div className="mt-3 flex flex-col gap-2 border-t border-[var(--mist-soft)] pt-3">
                                <label htmlFor={`edit-${claim.id}`} className="visually-hidden">
                                  Edit requirement text
                                </label>
                                <input
                                  id={`edit-${claim.id}`}
                                  type="text"
                                  value={editDraft}
                                  onChange={(e) => setEditDraft(e.target.value)}
                                  className="min-h-9 flex-1 rounded-lg border border-[var(--mist)] bg-[var(--canvas)] px-3 text-sm"
                                />
                                <div className="grid grid-cols-2 gap-2 text-sm">
                                  <label>Owner
                                    <select className="block w-full rounded-lg border border-[var(--mist)] p-2" value={editOwner}
                                      onChange={event => setEditOwner(event.target.value as RequirementClaim["actor"])}>
                                      <option value="unspecified">Unspecified</option>
                                      <option value="builder">Your team</option>
                                      <option value="client">Client</option>
                                      <option value="shared">Shared</option>
                                      <option value="third_party">Third party</option>
                                    </select>
                                  </label>
                                  <label>Commitment
                                    <select className="block w-full rounded-lg border border-[var(--mist)] p-2" value={editLevel}
                                      onChange={event => setEditLevel(event.target.value as RequirementClaim["modality"])}>
                                      <option value="mandatory">Required</option>
                                      <option value="optional">Optional</option>
                                      <option value="conditional">Conditional</option>
                                      <option value="excluded">Excluded</option>
                                    </select>
                                  </label>
                                </div>
                                <p className="text-xs">After a change, review the item again before including it in the brief.</p>
                                <div className="flex gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (!editDraft.trim()) return;
                                      updateCurrentRevision((rev) =>
                                        editClaimInRevision(rev, claim.id, { statement: editDraft, actor: editOwner, modality: editLevel })
                                      );
                                      setClaimFilter("All");
                                      setEditingClaimId(null);
                                    }}
                                    className="pressable min-h-9 cursor-pointer rounded-lg bg-[var(--forest)] px-3 text-xs font-semibold text-white"
                                  >
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingClaimId(null)}
                                    className="pressable min-h-9 cursor-pointer rounded-lg border border-[var(--mist)] px-2.5 text-xs"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            )}
                          </li>
                        );
                      })}
                      </ul>
                    </section>
                    );
                  })}
                  <details className="no-print rounded-xl border border-[var(--mist)] p-3">
                    <summary className="cursor-pointer text-sm font-medium">What still affects the estimate?</summary>
                    <ReadinessCard readiness={readiness} onJumpToClarify={() => setActiveStage("clarify")} />
                  </details>

                </div>
              )}

              {/* STAGE 2: CLARIFY */}
              <div hidden={activeStage !== "clarify"} className="no-print">
                <ClarificationPanel
                  revision={revision}
                  suggestedFollowUpDemo={activePreset?.suggestedFollowUp}
                  onCopyFailed={setFallbackCopyText}
                  onApplyProposal={(proposal: ClarifyProposalResult, newSource: SourceRecord) => {
                    updateCurrentRevision((rev) => applyClarificationToRevision(rev, proposal, newSource) ?? rev);
                    if (proposal.addedClaims[0]) {
                      setSelectedClaimId(proposal.addedClaims[0].id);
                    }
                  }}
                  onApplyManual={(params) => {
                    updateCurrentRevision((rev) => applyManualClarificationToRevision(rev, params));
                  }}
                  onMarkNotApplicable={(issueId, reason) => {
                    updateCurrentRevision((rev) => ({
                      ...rev,
                      revisionId: `rev-${Number(rev.revisionId.replace("rev-", "") || 1) + 1}`,
                      parentRevisionId: rev.revisionId,
                      issues: rev.issues.map((i) =>
                        i.id === issueId
                          ? { ...i, state: "not_applicable", notApplicableReason: reason }
                          : i
                      ),
                      changeSummary: "Skipped non-applicable question",
                      createdAt: new Date().toISOString(),
                    }));
                  }}
                />
              </div>

              {/* STAGE 3: FINAL BRIEF */}
              <div hidden={activeStage !== "brief"}>
                <BriefEditorPanel
                  revision={revision}
                  onCopyFailed={setFallbackCopyText}
                  onSaveTerm={(type, statement, id) => updateCurrentRevision(rev => id
                    ? editClaimInRevision(rev, id, {statement, status: "confirmed", attestManually: true})
                    : addManualClaimToRevision(rev, {statement, type, modality: "mandatory", actor: "unspecified", provenance: "original_client"}))}
                  onUpdateTitle={title => updateCurrentRevision(rev => ({...rev, projectTitle: title}))}
                  onUpdateSummary={summary => updateCurrentRevision(rev => ({...rev, projectSummary: summary, summaryEdited: true}))}
                  onUpdateNotes={notes => updateCurrentRevision(rev => ({...rev, freeformNotes: notes}))}
                  onToggleChecklistItem={(claimId) =>
                    updateCurrentRevision((rev) => ({
                      ...rev,
                      checklistDoneMap: {
                        ...rev.checklistDoneMap,
                        [claimId]: !rev.checklistDoneMap[claimId],
                      },
                      changeSummary: "Updated checklist item",
                    }))
                  }
                  onSelectClaim={(claimId) => {
                    setSelectedClaimId(claimId);
                    setClaimFilter("All");
                    setActiveStage("review");
                    if (window.innerWidth < 1024) setMobileSourceOpen(true);
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
