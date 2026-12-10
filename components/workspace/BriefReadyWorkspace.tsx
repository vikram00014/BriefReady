"use client";

import {
  AlertCircle,
  AlertOctagon,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleDashed,
  Edit3,
  Eye,
  FileUp,
  FolderOpen,
  HelpCircle,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  ShieldCheck,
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
import { exportBriefToMarkdown } from "@/lib/analysis/composer";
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

type ActiveTab = "review" | "clarify" | "brief";
type ClaimFilter = "all" | "confirmed" | "unclear" | "optional_excluded";

export function BriefReadyWorkspace() {
  const [draftText, setDraftText] = useState("");
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);
  const [showPrivacyShield, setShowPrivacyShield] = useState(false);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisStage, setAnalysisStage] = useState("");
  const [apiError, setApiError] = useState<{ message: string; allowManualFallback: boolean } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const activeOpRef = useRef<string | null>(null);

  const [history, setHistory] = useState<WorkspaceHistoryState>(INITIAL_HISTORY_STATE);
  const revision = history.present;

  const [activeTab, setActiveTab] = useState<ActiveTab>("review");
  const [claimFilter, setClaimFilter] = useState<ClaimFilter>("all");
  const [selectedClaimId, setSelectedClaimId] = useState<string | null>(null);
  const [mobileSourceOpen, setMobileSourceOpen] = useState(false);

  // Inline claim editing
  const [editingClaimId, setEditingClaimId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");

  // Manual add requirement drawer
  const [showAddClaim, setShowAddClaim] = useState(false);
  const [newClaimText, setNewClaimText] = useState("");
  const [newClaimQuote, setNewClaimQuote] = useState("");
  const [newClaimType, setNewClaimType] = useState<RequirementClaim["type"]>("deliverable");
  const [newClaimActor, setNewClaimActor] = useState<RequirementClaim["actor"]>("builder");
  const [newClaimModality, setNewClaimModality] = useState<RequirementClaim["modality"]>("mandatory");
  const [newClaimProvenance, setNewClaimProvenance] =
    useState<RequirementClaim["provenance"]>("original_client");

  // Opt-in local saved drafts (IndexedDB)
  const [savedProjects, setSavedProjects] = useState<SavedProjectEntry[]>([]);
  const [showSavedDrawer, setShowSavedDrawer] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  // Clipboard denied selectable fallback
  const [fallbackCopyText, setFallbackCopyText] = useState<string | null>(null);

  const inputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void listSavedProjects().then(setSavedProjects);
  }, []);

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

  const handleLoadFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 100_000) {
      setInputError("Local text file is too large (max 100 KB). Paste the key excerpt instead.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      setDraftText(content.slice(0, MAX_SOURCE_LENGTH));
      setInputError(null);
      setActivePresetId(null);
    };
    reader.readAsText(file);
  };

  const openPrivacyShield = () => {
    if (!draftText.trim()) {
      setInputError("Paste a client project request first (or load one of the synthetic examples below).");
      return;
    }
    if (draftText.length > MAX_SOURCE_LENGTH) {
      setInputError(`Request exceeds the ${MAX_SOURCE_LENGTH.toLocaleString()} character limit.`);
      return;
    }
    setInputError(null);
    setApiError(null);
    setShowPrivacyShield(true);
  };

  const startManualReview = () => {
    if (!draftText.trim()) {
      setInputError("Paste a project request first to open Manual Review.");
      return;
    }
    const manualRev = createManualRevision(draftText.trim());
    setHistory({ past: [], present: manualRev, future: [], activeOperationId: null });
    setSelectedClaimId(null);
    setActiveTab("review");
    setApiError(null);
    setShowPrivacyShield(false);
  };

  const runAnalysis = async (approved: {
    originalText: string;
    redactedText: string;
    segments: RedactionSegment[];
  }) => {
    setShowPrivacyShield(false);
    setApiError(null);
    setIsAnalyzing(true);
    setAnalysisStage("Validating input & extracting atomic requirements with Gemini...");

    const operationId = createId("op");
    const sourceId = createId("src");
    activeOpRef.current = operationId;

    const controller = new AbortController();
    abortRef.current = controller;

    // Honest stage hint update while awaiting response (no fake completion!)
    const stageTimer = setTimeout(() => {
      if (activeOpRef.current === operationId) {
        setAnalysisStage("Running EvidenceLock exact span checks & Gemini Decision 1 verification...");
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

      const data = await resp.json();

      // Stale / cancelled operation guard
      if (activeOpRef.current !== operationId) return;

      if (!resp.ok || !data.ok) {
        setApiError({
          message: data.message ?? "Analysis could not complete. Your draft is preserved.",
          allowManualFallback: data.allowManualFallback !== false,
        });
        return;
      }

      const hydrated = hydrateLocalOriginalSource(
        data.revision as ProjectRevision,
        approved.originalText,
        approved.segments
      );

      setHistory({
        past: [],
        present: hydrated,
        future: [],
        activeOperationId: operationId,
      });
      setSelectedClaimId(hydrated.claims[0]?.id ?? null);
      setActiveTab("review");
    } catch (err) {
      if ((err as Error)?.name === "AbortError") {
        setAnalysisStage("");
        return;
      }
      if (activeOpRef.current === operationId) {
        setApiError({
          message: "Could not reach the analysis route. Your input is preserved — retry or switch to Manual Review.",
          allowManualFallback: true,
        });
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
      return pushRevision(prev, updater(prev.present));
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
        issues: [...regeneratedOpen, ...preservedResolved],
        changeSummary: `Switched profile to ${DOMAIN_PROFILES[nextCategory].label}`,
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
        changeSummary: `Selected exact source occurrence for ${evidenceId}`,
      };
    });
  };

  const handleSaveLocally = async () => {
    if (!revision) return;
    const ok = await saveProjectLocally(revision);
    if (ok) {
      setSavedProjects(await listSavedProjects());
      setSaveFeedback("Saved locally in this browser");
      setTimeout(() => setSaveFeedback(null), 2200);
    } else {
      setSaveFeedback("Browser storage unavailable — use Export .md");
      setTimeout(() => setSaveFeedback(null), 3000);
    }
  };

  const filteredClaims = useMemo(() => {
    if (!revision) return [];
    return revision.claims.filter((c) => {
      if (claimFilter === "all") return true;
      if (claimFilter === "confirmed") return c.status === "confirmed" && c.modality !== "excluded";
      if (claimFilter === "unclear") return c.status === "unclear" && c.modality !== "optional" && c.modality !== "conditional";
      return c.modality === "optional" || c.modality === "conditional" || c.modality === "excluded";
    });
  }, [revision, claimFilter]);

  return (
    <div className="space-y-6">
      {/* Privacy Shield native modal */}
      <PrivacyShieldDialog
        open={showPrivacyShield}
        originalText={draftText}
        onCancel={() => setShowPrivacyShield(false)}
        onApprove={runAnalysis}
        onManualReview={startManualReview}
      />

      {/* Clipboard denied selectable fallback */}
      {fallbackCopyText && (
        <div
          role="alert"
          className="rounded-lg border border-[#d7c28a] bg-[var(--amber-bg)]/70 p-4 text-xs text-[var(--amber-ink)]"
        >
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <strong>Clipboard access was blocked by your browser — copy directly from below:</strong>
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
            className="w-full rounded border border-[var(--line)] bg-[var(--paper)] p-2 font-mono text-xs text-[var(--ink)]"
          />
        </div>
      )}

      {/* STAGE 1: CAPTURE / INTAKE VIEW (Shown immediately when no active review is open) */}
      {!revision && (
        <div className="mx-auto max-w-4xl space-y-6">
          <div className="space-y-2">
            <div className="kicker">Evidence-Driven Scope Intelligence · No Login Required</div>
            <h1 className="font-editorial m-0 text-3xl text-[var(--deep)] sm:text-4xl">
              Never agree to a project you don&apos;t fully understand.
            </h1>
            <p className="max-w-2xl text-sm text-[var(--muted)] sm:text-base">
              Paste a messy client email, chat message, or meeting note. BriefReady separates{" "}
              <strong className="text-[var(--ink)]">Confirmed requirements</strong> from{" "}
              <strong className="text-[var(--ink)]">Unclear wording</strong> and{" "}
              <strong className="text-[var(--ink)]">Missing decisions</strong>, cites exact original phrases, and
              builds an editable brief and client checklist without inventing assumptions.
            </p>
          </div>

          <section
            aria-label="Project request intake"
            className="rounded-xl border border-[var(--line)] bg-[var(--paper-elevated)] p-5 shadow-xs"
          >
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <label htmlFor={inputId} className="text-sm font-semibold text-[var(--deep)]">
                Paste client project request
              </label>

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.md,text/plain,text/markdown"
                  className="visually-hidden"
                  onChange={(e) => handleLoadFile(e.target.files?.[0])}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md border border-[var(--line)] bg-[var(--paper)] px-2.5 text-xs font-medium text-[var(--deep)] hover:bg-[var(--stone)]"
                >
                  <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                  Load .txt / .md
                </button>

                {savedProjects.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowSavedDrawer((v) => !v)}
                    aria-expanded={showSavedDrawer}
                    className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md border border-[var(--line)] bg-[var(--paper)] px-2.5 text-xs font-medium text-[var(--deep)] hover:bg-[var(--stone)]"
                  >
                    <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    Saved drafts ({savedProjects.length})
                  </button>
                )}
              </div>
            </div>

            <textarea
              id={inputId}
              rows={7}
              value={draftText}
              onChange={(e) => {
                setDraftText(e.target.value);
                if (inputError) setInputError(null);
              }}
              aria-describedby="intake-privacy-hint"
              placeholder='e.g., "Build a four-page bakery website. We will send the photos. Make it modern and launch soon. Maybe add a gallery later. No online ordering at launch."'
              className="w-full rounded-lg border border-[var(--line)] bg-[var(--paper)] p-3.5 text-sm leading-relaxed text-[var(--ink)] placeholder:text-[var(--muted)]/70"
            />

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
              <span id="intake-privacy-hint" className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--green)]" aria-hidden="true" />
                Privacy Shield lets you redact emails, phone numbers, or secrets locally before AI sees anything.
              </span>
              <span className="font-mono">
                {draftText.length.toLocaleString()} / {MAX_SOURCE_LENGTH.toLocaleString()} chars
              </span>
            </div>

            {inputError && (
              <p role="alert" className="mt-2 text-xs font-medium text-[var(--danger-ink)]">
                {inputError}
              </p>
            )}

            {apiError && (
              <div
                role="alert"
                className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#e3b8b5] bg-[var(--danger-bg)] p-3 text-xs text-[var(--danger-ink)]"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{apiError.message}</span>
                </div>
                {apiError.allowManualFallback && (
                  <button
                    type="button"
                    onClick={startManualReview}
                    className="pressable shrink-0 cursor-pointer rounded-md bg-[var(--paper)] px-3 py-1.5 font-semibold text-[var(--deep)] ring-1 ring-[var(--line)] hover:bg-[var(--stone)]"
                  >
                    Continue in Manual Review
                  </button>
                )}
              </div>
            )}

            {/* Honest real-time analysis progress */}
            {isAnalyzing && (
              <div className="mt-4 space-y-2 rounded-lg border border-[var(--line)] bg-[var(--stone)] p-3.5">
                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--deep)]">
                  <span>{analysisStage}</span>
                  <button
                    type="button"
                    onClick={cancelAnalysis}
                    className="pressable cursor-pointer rounded border border-[var(--line)] bg-[var(--paper)] px-2.5 py-1 text-xs font-medium text-[var(--ink)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger-ink)]"
                  >
                    Cancel
                  </button>
                </div>
                <progress
                  aria-label="Analyzing project request"
                  className="h-2 w-full overflow-hidden rounded-full accent-[var(--green)]"
                />
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isAnalyzing}
                  onClick={openPrivacyShield}
                  className="pressable inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg bg-[var(--deep)] px-5 text-sm font-semibold text-white hover:bg-[#195342] disabled:opacity-50"
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  {isAnalyzing ? "Analyzing..." : "Analyze Request"}
                </button>

                <button
                  type="button"
                  disabled={isAnalyzing}
                  onClick={startManualReview}
                  className="pressable inline-flex min-h-10 cursor-pointer items-center rounded-lg border border-[var(--line)] bg-[var(--paper)] px-4 text-sm font-medium text-[var(--deep)] hover:bg-[var(--stone)] disabled:opacity-50"
                >
                  Manual Review (No AI)
                </button>
              </div>

              {draftText.length > 0 && !isAnalyzing && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftText("");
                    setActivePresetId(null);
                    setApiError(null);
                  }}
                  className="pressable inline-flex min-h-8 cursor-pointer items-center text-xs text-[var(--muted)] hover:text-[var(--ink)]"
                >
                  Clear input
                </button>
              )}
            </div>
          </section>

          {/* Saved local drafts drawer (opt-in IndexedDB) */}
          {showSavedDrawer && savedProjects.length > 0 && (
            <section
              aria-label="Locally saved drafts"
              className="rounded-xl border border-[var(--line)] bg-[var(--stone)] p-4"
            >
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <h2 className="font-editorial m-0 text-base text-[var(--deep)]">
                  Saved Drafts on This Device (IndexedDB)
                </h2>
                <button
                  type="button"
                  onClick={async () => {
                    if (window.confirm("Delete all locally saved BriefReady drafts on this device?")) {
                      await clearAllSavedProjects();
                      setSavedProjects([]);
                      setShowSavedDrawer(false);
                    }
                  }}
                  className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1 rounded px-2 text-xs font-medium text-[var(--danger-ink)] hover:bg-[var(--danger-bg)]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear all local data
                </button>
              </div>
              <ul className="m-0 list-none space-y-2 p-0">
                {savedProjects.map((entry) => (
                  <li
                    key={entry.projectId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--line-soft)] bg-[var(--paper)] px-3.5 py-2.5 text-sm"
                  >
                    <div>
                      <div className="font-semibold text-[var(--deep)]">{entry.title}</div>
                      <div className="text-[11px] text-[var(--muted)]">
                        Saved {new Date(entry.updatedAt).toLocaleString()} · {entry.revision.claims.length} claims
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setHistory({
                            past: [],
                            present: entry.revision,
                            future: [],
                            activeOperationId: null,
                          });
                          setSelectedClaimId(entry.revision.claims[0]?.id ?? null);
                          setShowSavedDrawer(false);
                        }}
                        className="pressable inline-flex min-h-8 cursor-pointer items-center rounded-md bg-[var(--deep)] px-3 text-xs font-semibold text-white"
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete saved draft ${entry.title}`}
                        onClick={async () => {
                          await deleteSavedProject(entry.projectId);
                          setSavedProjects(await listSavedProjects());
                        }}
                        className="pressable inline-flex min-h-8 min-w-8 cursor-pointer items-center justify-center rounded-md border border-[var(--line-soft)] text-[var(--muted)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger-ink)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Synthetic 1-Click Demo Presets */}
          <section aria-labelledby="presets-heading" className="space-y-2.5">
            <h2 id="presets-heading" className="kicker m-0">
              Try a Synthetic Example Request (1-Click Load)
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {DEMO_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setDraftText(preset.requestText);
                    setActivePresetId(preset.id);
                    setInputError(null);
                    setApiError(null);
                  }}
                  className={cn(
                    "pressable flex cursor-pointer flex-col items-start rounded-lg border p-3.5 text-left transition-colors",
                    activePresetId === preset.id
                      ? "border-[var(--green)] bg-[var(--mint)]/35"
                      : "border-[var(--line)] bg-[var(--paper-elevated)] hover:bg-[var(--stone)]"
                  )}
                >
                  <span className="rounded bg-[var(--stone)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--green)]">
                    {preset.badge}
                  </span>
                  <span className="mt-1.5 text-sm font-semibold text-[var(--deep)]">{preset.label}</span>
                  <span className="mt-1 text-xs text-[var(--muted)]">{preset.description}</span>
                </button>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* STAGE 2–4: ACTIVE SPLIT-PANE REVIEW WORKSPACE */}
      {revision && readiness && (
        <div className="space-y-4">
          {/* Mobile Source Sheet */}
          <MobileSourceSheet
            open={mobileSourceOpen}
            sources={revision.sources}
            activeClaim={activeClaim}
            activeEvidence={activeEvidence}
            onClose={() => setMobileSourceOpen(false)}
            onSelectOccurrence={handleSelectOccurrence}
          />

          {/* Top Workspace Action Bar */}
          <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--paper-elevated)] px-4 py-3 shadow-xs">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-editorial m-0 truncate text-xl text-[var(--deep)]">
                  {revision.projectTitle}
                </h1>
                <span className="rounded bg-[var(--stone)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--muted)]">
                  {revision.revisionId}
                </span>
                {revision.metadata && (
                  <span className="rounded bg-[var(--mint)]/60 px-2 py-0.5 text-[11px] font-medium text-[var(--mint-ink)]">
                    {revision.metadata.mode === "ai_verified"
                      ? `EvidenceLock · ${(revision.metadata.latencyMs / 1000).toFixed(1)}s`
                      : revision.metadata.mode === "manual"
                        ? "Manual Review"
                        : "Exact-Match Only (Verifier Offline)"}
                  </span>
                )}
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
                <label htmlFor="category-override" className="font-medium">
                  Profile:
                </label>
                <select
                  id="category-override"
                  value={revision.categoryOverride ?? revision.category}
                  onChange={(e) => handleCategoryChange(e.target.value as ProjectCategory)}
                  className="rounded border border-[var(--line-soft)] bg-[var(--paper)] px-2 py-0.5 text-xs font-medium text-[var(--deep)]"
                >
                  {Object.values(DOMAIN_PROFILES).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <span>· {revision.changeSummary}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={history.past.length === 0}
                onClick={() => setHistory(undoRevision)}
                aria-label="Undo last change"
                className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--paper)] px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--stone)] disabled:opacity-40"
              >
                <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                Undo
              </button>

              <button
                type="button"
                disabled={history.future.length === 0}
                onClick={() => setHistory(redoRevision)}
                aria-label="Redo change"
                className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--paper)] px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--stone)] disabled:opacity-40"
              >
                <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
                Redo
              </button>

              <button
                type="button"
                onClick={handleSaveLocally}
                className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--paper)] px-2.5 text-xs font-medium text-[var(--deep)] hover:bg-[var(--stone)]"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                {saveFeedback ?? "Save locally"}
              </button>

              <CopyButton
                variant="primary"
                size="sm"
                label="Copy brief"
                getText={() => exportBriefToMarkdown(revision)}
                onCopyFailed={setFallbackCopyText}
              />

              <button
                type="button"
                onClick={() => {
                  setHistory(INITIAL_HISTORY_STATE);
                  setSelectedClaimId(null);
                  setApiError(null);
                }}
                className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md px-2.5 text-xs font-medium text-[var(--muted)] hover:bg-[var(--stone)] hover:text-[var(--ink)]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                New request
              </button>
            </div>
          </div>

          {/* Warnings banner if any deterministic guard fired */}
          {revision.metadata && revision.metadata.warnings.length > 0 && (
            <div className="no-print rounded-lg border border-[#d7c28a] bg-[var(--amber-bg)]/60 px-4 py-2.5 text-xs text-[var(--amber-ink)]">
              <strong>EvidenceLock notices:</strong> {revision.metadata.warnings.join(" · ")}
            </div>
          )}

          {/* Split-Pane Layout: Source on Left (sticky desktop), Decisions & Brief on Right */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <aside
              aria-label="Original source and evidence"
              className="no-print hidden lg:col-span-5 lg:block"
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

            <div className="space-y-4 lg:col-span-7">
              <div className="no-print">
                <ReadinessCard readiness={readiness} />
              </div>

              {/* Apple-design critically damped spring segmented tabs */}
              <div
                role="tablist"
                aria-label="Workspace sections"
                className="no-print flex gap-1 rounded-lg border border-[var(--line)] bg-[var(--stone)] p-1"
              >
                {(
                  [
                    { id: "review", label: `Scope review (${revision.claims.length})` },
                    {
                      id: "clarify",
                      label: `Clarify & Scope Guardian (${revision.issues.filter((i) => i.state === "open").length})`,
                    },
                    { id: "brief", label: "Brief & checklist" },
                  ] as const
                ).map((tab) => {
                  const selected = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setActiveTab(tab.id)}
                      className={cn(
                        "relative flex-1 cursor-pointer rounded-md px-3 py-2 text-xs font-semibold transition-colors sm:text-sm",
                        selected ? "text-[var(--deep)]" : "text-[var(--muted)] hover:text-[var(--ink)]"
                      )}
                    >
                      {selected && (
                        <motion.span
                          layoutId="active-workspace-tab"
                          transition={{ type: "spring", bounce: 0, duration: 0.32 }}
                          className="absolute inset-0 rounded-md bg-[var(--paper)] shadow-xs ring-1 ring-[var(--line-soft)]"
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* TAB 1: SCOPE REVIEW (Claims + EvidenceLock) */}
              {activeTab === "review" && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter requirements">
                      {(
                        [
                          { id: "all", label: "All" },
                          { id: "confirmed", label: "Confirmed" },
                          { id: "unclear", label: "Unclear" },
                          { id: "optional_excluded", label: "Optional / Excluded" },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          aria-pressed={claimFilter === f.id}
                          onClick={() => setClaimFilter(f.id)}
                          className={cn(
                            "pressable min-h-8 cursor-pointer rounded-full border px-3 text-xs font-medium",
                            claimFilter === f.id
                              ? "border-[var(--deep)] bg-[var(--deep)] text-white"
                              : "border-[var(--line)] bg-[var(--paper)] text-[var(--muted)] hover:bg-[var(--stone)]"
                          )}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowAddClaim((v) => !v)}
                      className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--paper)] px-2.5 text-xs font-semibold text-[var(--deep)] hover:bg-[var(--stone)]"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Add item
                    </button>
                  </div>

                  {/* Manual Add Requirement Form */}
                  {showAddClaim && (
                    <div className="space-y-2.5 rounded-lg border border-[var(--green)] bg-[var(--paper-elevated)] p-4">
                      <h3 className="font-editorial m-0 text-sm text-[var(--deep)]">Add Requirement Manually</h3>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div>
                          <label htmlFor="new-claim-stmt" className="mb-1 block text-xs font-semibold">
                            Requirement statement
                          </label>
                          <input
                            id="new-claim-stmt"
                            type="text"
                            value={newClaimText}
                            onChange={(e) => setNewClaimText(e.target.value)}
                            placeholder="e.g., Support dark mode toggle"
                            className="min-h-9 w-full rounded border border-[var(--line)] bg-[var(--paper)] px-2.5 text-sm"
                          />
                        </div>
                        <div>
                          <label htmlFor="new-claim-quote" className="mb-1 block text-xs font-semibold">
                            Exact phrase from original (optional)
                          </label>
                          <input
                            id="new-claim-quote"
                            type="text"
                            value={newClaimQuote}
                            onChange={(e) => setNewClaimQuote(e.target.value)}
                            placeholder="Exact substring to highlight"
                            className="min-h-9 w-full rounded border border-[var(--line)] bg-[var(--paper)] px-2.5 text-sm"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <select
                          aria-label="Category"
                          value={newClaimType}
                          onChange={(e) => setNewClaimType(e.target.value as RequirementClaim["type"])}
                          className="min-h-8 rounded border border-[var(--line)] bg-[var(--paper)] px-2 text-xs"
                        >
                          <option value="deliverable">Deliverable</option>
                          <option value="functional">Functional</option>
                          <option value="timeline">Timeline</option>
                          <option value="budget">Budget</option>
                          <option value="responsibility">Responsibility</option>
                          <option value="acceptance">Acceptance</option>
                        </select>
                        <select
                          aria-label="Actor"
                          value={newClaimActor}
                          onChange={(e) => setNewClaimActor(e.target.value as RequirementClaim["actor"])}
                          className="min-h-8 rounded border border-[var(--line)] bg-[var(--paper)] px-2 text-xs"
                        >
                          <option value="builder">Builder</option>
                          <option value="client">Client</option>
                          <option value="shared">Shared</option>
                        </select>
                        <select
                          aria-label="Modality"
                          value={newClaimModality}
                          onChange={(e) => setNewClaimModality(e.target.value as RequirementClaim["modality"])}
                          className="min-h-8 rounded border border-[var(--line)] bg-[var(--paper)] px-2 text-xs"
                        >
                          <option value="mandatory">Mandatory</option>
                          <option value="optional">Optional</option>
                          <option value="conditional">Conditional</option>
                          <option value="excluded">Excluded</option>
                        </select>
                        <select
                          aria-label="Provenance"
                          value={newClaimProvenance}
                          onChange={(e) =>
                            setNewClaimProvenance(e.target.value as RequirementClaim["provenance"])
                          }
                          className="min-h-8 rounded border border-[var(--line)] bg-[var(--paper)] px-2 text-xs"
                        >
                          <option value="original_client">From original request</option>
                          <option value="client_clarification">Client clarification</option>
                          <option value="user_decision">Proposed by you</option>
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
                          className="pressable inline-flex min-h-8 cursor-pointer items-center rounded-md bg-[var(--deep)] px-3 text-xs font-semibold text-white disabled:opacity-50"
                        >
                          Add requirement
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowAddClaim(false)}
                          className="pressable inline-flex min-h-8 cursor-pointer items-center rounded-md border border-[var(--line)] px-3 text-xs"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {filteredClaims.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-[var(--line)] p-6 text-center text-sm text-[var(--muted)]">
                      No requirements in this filter. Switch filters or click <strong>Add item</strong>.
                    </div>
                  ) : (
                    <ul className="m-0 list-none space-y-2.5 p-0">
                      {filteredClaims.map((claim) => {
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
                              : claim.status === "confirmed"
                                ? {
                                    label: "Confirmed",
                                    icon: <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />,
                                    cls: "bg-[var(--mint)] text-[var(--mint-ink)]",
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
                              "rounded-lg border p-3.5 transition-colors",
                              isSelected
                                ? "border-[var(--green)] bg-[#eef7f0] shadow-xs"
                                : "border-[var(--line)] bg-[var(--paper-elevated)] hover:bg-[var(--stone)]/60"
                            )}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => setSelectedClaimId(claim.id)}
                                className="flex flex-1 cursor-pointer flex-col items-start text-left"
                              >
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold ${statusBadge.cls}`}
                                  >
                                    {statusBadge.icon}
                                    {statusBadge.label}
                                  </span>
                                  <span className="rounded bg-[var(--stone)] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--muted)]">
                                    {claim.type}
                                  </span>
                                  {claim.modality !== "mandatory" && claim.modality !== "excluded" && (
                                    <span className="rounded bg-[var(--amber-bg)] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--amber-ink)]">
                                      {claim.modality}
                                    </span>
                                  )}
                                  {claim.actor === "client" && (
                                    <span className="rounded bg-[#e6eef2] px-1.5 py-0.5 text-[10px] font-semibold text-[#1f4d61]">
                                      Client responsibility
                                    </span>
                                  )}
                                  {claim.provenance === "client_clarification" && (
                                    <span className="rounded bg-[var(--mint)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--mint-ink)]">
                                      Client clarification
                                    </span>
                                  )}
                                  {claim.provenance === "user_decision" && (
                                    <span className="rounded bg-[var(--amber-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--amber-ink)]">
                                      Proposed by you
                                    </span>
                                  )}
                                </div>

                                <p className="mt-1.5 mb-0 text-sm font-semibold text-[var(--deep)]">
                                  {claim.statement}
                                </p>

                                {ev && (
                                  <p className="mt-1 mb-0 text-xs text-[var(--muted)]">
                                    Quote: &ldquo;{ev.quote}&rdquo;
                                    {claim.verificationState === "exact_and_supported" && " · Verified"}
                                    {claim.verificationState === "stale_after_edit" && " · Edited (re-review)"}
                                  </p>
                                )}

                                {claim.ambiguityReason && (
                                  <p className="mt-1 mb-0 text-xs text-[var(--amber-ink)]">{claim.ambiguityReason}</p>
                                )}
                              </button>

                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedClaimId(claim.id);
                                    setMobileSourceOpen(true);
                                  }}
                                  className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1 rounded border border-[var(--line)] bg-[var(--paper)] px-2 text-xs font-medium text-[var(--deep)] lg:hidden"
                                >
                                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                  Show source
                                </button>

                                <button
                                  type="button"
                                  aria-label={`Edit requirement ${claim.id}`}
                                  onClick={() => {
                                    setEditingClaimId(isEditing ? null : claim.id);
                                    setEditDraft(claim.statement);
                                  }}
                                  className="pressable inline-flex min-h-8 min-w-8 cursor-pointer items-center justify-center rounded border border-[var(--line-soft)] bg-[var(--paper)] text-[var(--muted)] hover:text-[var(--deep)]"
                                >
                                  <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>

                                {claim.status !== "confirmed" &&
                                  claim.modality !== "optional" &&
                                  claim.modality !== "conditional" &&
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
                                      className="pressable inline-flex min-h-8 cursor-pointer items-center gap-1 rounded border border-[var(--line)] bg-[var(--paper)] px-2 text-xs font-medium text-[var(--mint-ink)] hover:bg-[var(--mint)]/40"
                                    >
                                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                      Confirm
                                    </button>
                                  )}
                              </div>
                            </div>

                            {isEditing && (
                              <div className="mt-2.5 flex flex-col gap-2 border-t border-[var(--line-soft)] pt-2.5 sm:flex-row">
                                <label htmlFor={`edit-${claim.id}`} className="visually-hidden">
                                  Edit requirement text
                                </label>
                                <input
                                  id={`edit-${claim.id}`}
                                  type="text"
                                  value={editDraft}
                                  onChange={(e) => setEditDraft(e.target.value)}
                                  className="min-h-8 flex-1 rounded border border-[var(--line)] bg-[var(--paper)] px-2.5 text-sm"
                                />
                                <div className="flex gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (!editDraft.trim()) return;
                                      updateCurrentRevision((rev) =>
                                        editClaimInRevision(rev, claim.id, { statement: editDraft })
                                      );
                                      setEditingClaimId(null);
                                    }}
                                    className="pressable min-h-8 cursor-pointer rounded bg-[var(--deep)] px-3 text-xs font-semibold text-white"
                                  >
                                    Save edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingClaimId(null)}
                                    className="pressable min-h-8 cursor-pointer rounded border border-[var(--line)] px-2.5 text-xs"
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
                  )}

                  {/* Quick link to next stage */}
                  <div className="flex justify-end pt-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab("clarify")}
                      className="pressable inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-md bg-[var(--stone)] px-3.5 text-xs font-semibold text-[var(--deep)] hover:bg-[#e5ebe3]"
                    >
                      Next: Clarify open questions ({revision.issues.filter((i) => i.state === "open").length})
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}

              {/* TAB 2: CLARIFY & SCOPE GUARDIAN */}
              {activeTab === "clarify" && (
                <ClarificationPanel
                  revision={revision}
                  suggestedFollowUpDemo={activePreset?.suggestedFollowUp}
                  onCopyFailed={setFallbackCopyText}
                  onApplyProposal={(proposal: ClarifyProposalResult, newSource: SourceRecord) => {
                    updateCurrentRevision((rev) => applyClarificationToRevision(rev, proposal, newSource) ?? rev);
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
                      changeSummary: `Marked ${issueId} not applicable`,
                      createdAt: new Date().toISOString(),
                    }));
                  }}
                />
              )}

              {/* TAB 3: DETERMINISTIC BRIEF & CHECKLIST EDITOR */}
              {activeTab === "brief" && (
                <BriefEditorPanel
                  revision={revision}
                  onCopyFailed={setFallbackCopyText}
                  onUpdateTitle={(title) =>
                    setHistory((prev) =>
                      prev.present ? { ...prev, present: { ...prev.present, projectTitle: title } } : prev
                    )
                  }
                  onUpdateSummary={(summary) =>
                    setHistory((prev) =>
                      prev.present ? { ...prev, present: { ...prev.present, projectSummary: summary } } : prev
                    )
                  }
                  onUpdateNotes={(notes) =>
                    setHistory((prev) =>
                      prev.present ? { ...prev, present: { ...prev.present, freeformNotes: notes } } : prev
                    )
                  }
                  onToggleChecklistItem={(claimId) =>
                    updateCurrentRevision((rev) => ({
                      ...rev,
                      checklistDoneMap: {
                        ...rev.checklistDoneMap,
                        [claimId]: !rev.checklistDoneMap[claimId],
                      },
                      changeSummary: `Toggled delivery checklist item ${claimId}`,
                    }))
                  }
                  onSelectClaim={(claimId) => {
                    setSelectedClaimId(claimId);
                    setActiveTab("review");
                    if (window.innerWidth < 1024) setMobileSourceOpen(true);
                  }}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
