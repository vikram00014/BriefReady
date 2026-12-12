# Round 2 release audit

Team Marvel · Vikram Kadam · 11 December 2026

The public baseline at the start of this review was `5b0a942`. The working tree included unpublished local extraction, privacy, storage and accessibility changes. They were retained in `55ef366`. Live evaluation uses synthetic requests or anonymized public job adaptations. Production logs record operation metadata.

| Priority and location | Reproduction and original behavior | Expected behavior and repair | Regression evidence |
|---|---|---|---|
| Critical · `lib/ai/pipeline.ts` | Select a budget question and submit an unrelated reply. The published pipeline treated targeting as resolution. The inherited patch still trusted the extractor's list. | A question gets its own semantic verdict. An unanswered or conflicting decision stays open. Builder suggestions cannot resolve client decisions. | Mock integration suite and six live reply cases. |
| Critical · `lib/ai/gemini.ts` | Keep a statement unchanged and change its owner or numeric constraint. The verifier received only the statement and quote. | Check the structured fields and quoted evidence together. Validate every returned decision. Retain missing verdicts for review. | Partial-verdict provider test, source-grounding integration suite and actor grading. |
| Critical · `lib/state/revisionReducer.ts` | Edit the actor on an AI-supported claim. The original verification badge survived. | Invalidate on actor, status, modality, statement and source occurrence changes. Keep builder proposals pending. | Release-integrity tests reproduced the original failure and pass after repair. |
| Critical · `lib/ai/pipeline.ts`, `lib/analysis/composer.ts` | Return a scope alert with an invented admin panel. The alert copied generated additions and suggested prose. | Compose the alert from checked claims. Derive the default overview from current confirmed scope. Label user-edited overviews separately in stored state. | Mock scope-change integration test excludes the invented item. |
| High · `lib/privacy/redactor.ts`, `PrivacyShieldDialog.tsx` | Mask overlapping ranges 0–5 and 2–9. Characters 5–9 leaked. Typing a detected contact back into an edited preview also allowed submission. | Merge overlapping spans and block detected sensitive edits. Preview the exact earlier context, with an opt-out. Persist custom term masking when preparing context from a restored draft. | Overlap regression, UTF-16 redactor tests and clarification privacy checks. Automatic detection has limited pattern coverage. |
| High · `lib/analysis/evidenceLock.ts`, `lib/analysis/readiness.ts` | Inspect repeated or case-drifted quotes, an existing asset treated as a future obligation, or a ready label inferred from a summary. | Fail closed on ambiguous/case-drifted evidence. Distinguish ownership from a commitment. Require supported mandatory category evidence and no open decisions for readiness. | EvidenceLock, reducer, readiness and project-equipment tests. External assessment checks residual semantic errors. |
| High · `lib/ai/gemini.ts` | A slow primary could consume verification time, and the provider adapter treated missing Decisions answers as a complete batch. | Budget extraction separately, stop on quota and safety failures, honor Retry-After and distinguish partial semantic coverage. Keep source text usable on failure. | Mocked 429, missing-model fallback and malformed-verdict tests, plus genuine live runs. |
| High · `components/clarify/ClarificationPanel.tsx`, reducer | Two requests or an undo/edit branch could present a result for the wrong revision. Length-based claim IDs could collide. | Bind proposals to operation and revision, cancel outdated requests, apply via functional state update, reject source and claim collisions, use random IDs. | Revision-bound apply, undo tests and public clarification smoke. Browser concurrency coverage is limited. |
| High · `app/api/*`, `next.config.ts` | Content-Length was optional and full text was allocated before the byte check. Cross-origin JSON had no explicit origin check. | Bound the incoming stream at 64 KiB, require JSON, and reject a mismatched browser Origin. Add CSP restrictions on connections, objects, forms, base URI and framing. | Synthetic route boundary tests and deployed response headers. Rate limits are per warm instance. |
| High · `package.json` | Initial clean install reported two critical and one moderate development dependency findings. | Upgrade Vitest and pin direct versions to the lockfile. | Clean install and npm audit on the release lockfile. |
| Major · `components/workspace/BriefReadyWorkspace.tsx`, header | Importing a large file silently discarded the tail. Header and tabs overflowed at 320 CSS pixels. | Keep the original draft on oversized import and allow narrow navigation to wrap. | File import test and Chrome/Firefox width checks at 320, 390, 768 and 1280 pixels. |
| Major · `lib/analysis/composer.ts` | Raw user-authored HTML or link markup could be interpreted by a downstream Markdown viewer. | Escape inserted Markdown and HTML metacharacters in exported prose. | Literal Markdown export unit test. |
| Major · `lib/storage/indexedDb.ts` | Browser storage can be blocked; a persistent save cannot succeed. | Use an in-tab draft fallback, disclose its lifetime and confirm individual draft deletion. | Blocked-storage browser test and reload check. |

## Evidence boundaries

The historical external run recorded four generic provider-unavailable responses and one timeout. It did not retain the underlying HTTP status for the four failures. Authentication, schema rejection, model unavailability and quota exhaustion cannot be reconstructed from those records. Current runs retain sanitized status, model and error category. The configured API key listed both selected Flash Lite models and Gemini Decision. The account quota figures came from the participant’s AI Studio dashboard snapshot. Project limits and live model availability can change.

Automated accessibility scans cover selected Chrome screens and serious or critical violations. Keyboard paths additionally run in WebKit on Windows. Firefox covers viewport and offline-after-load scenarios. Fresh offline navigation, assistive-technology user studies, distributed rate limiting, and independent human benchmark adjudication remain outside the measured coverage.

## Release measurements

External benchmark engine commit `dd3fc2f`. The ten requests were anonymized adaptations, so the reference list was known during development. Seven additional synthetic requests had reference objectives frozen before inference. The inputs and expected reply outcomes are checked into `tests/benchmark/`.

| External regression measure | Historical | Final engine |
|---|---:|---:|
| Completed including fallback | 5/10 | 9/10 |
| First extraction model succeeded | Unrecorded | 5/10 |
| Completed on fallback | Unrecorded | 4/10 (4/5 primary failures) |
| Confirmed mandatory statements supported | 17/20 | 38/39 |
| Correct owner | Unrecorded | 33/39 |
| Supported statement and correct owner | Unrecorded separately | 32/39 |
| Frozen objectives recovered | 14/37 | 31/37 |
| Quotes found at recorded offsets, all candidates | Unrecorded | 42/43 |
| Optional ideas incorrectly made mandatory | Unrecorded | 0/39 confirmed statements |
| Median / nearest-rank p95 latency, including failures | Unrecorded | 6.60 s / 12.27 s |

The historical scoring counted neutral, unspecified ownership on a constraint as acceptable. To expose missing owners in the current assessment, the strict metric intersects supported statements with correct actors. Six otherwise supported statements omitted an identifiable owner. One additional prediction expanded menu changes to a site build. Recall credits objectives materially present in the statements, including related statements taken together. A failed request earns zero recall. Precision only has a denominator when claims were emitted. Results are AI-assisted judgments, without independent human adjudication. Internal verification is not ground truth.

The final live reply suite settled two definite answers (including a negative yes/no answer) and kept four vague, unrelated, incomplete or contradictory budget/platform/date replies open, 6/6. The earlier candidate got 4/6, including one provider failure. The additional seven briefs all completed; they include Hindi, Hinglish and a third-party printer. Wrong or unspecified ownership remained visible, including the venue misclassified as the client. Source and run data are in `lib/benchmark/`.

The external run on intermediate commit `55ef366` is retained as `round2-external-candidate.json`. A separate precommit trial completed 10/10 public requests. The scored final result uses the committed engine run including its timeout. No run was substituted for a less successful final result.

The clean release engine installation passed npm audit with zero reported advisories. A literal scan of the tracked files and emitted client JavaScript found zero matches for the configured Gemini key. The scope of this check is the current source and production browser bundles. The shared provider budget can still be exhausted.

## Acceptance record

The final 15-case starter run on `dd3fc2f` returned 15 valid revisions, 56/56 exact confirmed-claim citations, 29/29 scripted objectives and zero matches on 13 optional/excluded scope traps. Median pipeline latency was 3.86 s and p95 was 7.13 s. The original starter run (58/58 citations) and all ten original external cases remain in the repository.

The Windows acceptance run passed lint, TypeScript, production build, 47 unit/integration checks and 17 browser checks. The WebKit copy of the Chrome-only accessibility scan was intentionally skipped. Browser coverage includes a real masked clarification request capture, file import and Markdown download. The live suites ran separately with genuine provider calls.

## Interface follow-up on 12 December

The comparison above remains the measured engine run. The following changes build on public release fe7eba9. Browser coverage is automated. No independent participant timing or universal accessibility claim is implied.

| Priority and location | Reproduction and cause | Correction and evidence |
| --- | --- | --- |
| High · PrivacyShieldDialog and ClarificationPanel | Preview a reply. Serialized JSON made the included earlier wording difficult to inspect. | A readable list uses the approved snapshot. The workflow test compares rendered claims and questions against the captured POST and checks manual masking and context opt-out. |
| High · composer and BriefEditorPanel | Assign a feature to the client or a third party. The old feature filter ignored the owner. | Client and external tasks stay outside the freelancer checklist. Unit coverage checks both. The mobile workflow changes ownership, checks that verification expires and inspects Markdown after review. |
| High · requestBody and API routes | Run Next on 127.0.0.1. Framework URL normalization caused a 403 on the same browser origin. | Match the browser Host including port and allow only loopback normalization. Integration tests reject unrelated origins and changed ports. Live local analysis and two follow-ups returned 200. |
| High · BriefReadyWorkspace | Start over, replace a typed request or follow Help. Unmounted panels and immediate reset risked losing edits. | Confirm replacement and reset, keep answer fields across tabs, open help separately and warn on unload. Workflow and resilience checks exercise cancellation, draft deletion, keyboard use and blocked storage. Unsubmitted forms are not saved in drafts. |
| Medium · composer and revisionReducer | Print from preview, edit a numeric term or copy the document. Preview clipping, stale constraints and internal revision IDs compromised handoff. | Print uses the document, edits clear stale structured bounds and the export omits internal IDs. Workflow checks budget undo/redo and print visibility. |
| Medium · localReview | Enter “We’ll design the checkout. No shipping at launch.” The parser missed contractions and confused launch exclusions with dates. | Local regression checks client ownership, exclusion and no automatic promotion. |
| Medium · evaluation | Open reliability. Development and external scores were difficult to distinguish. | External strict precision, owner accuracy, completion, recall and timing appear first with engine provenance. Development comparisons remain expandable. |

For browser reproduction run the commands in README. The five widths are 320, 390, 768, 1024 and 1440 CSS pixels. Tests cover separate website, shop, app, design and editing requests after loading the page. The parser can split a single task into related suggestions and may miss implicit ownership. Review the source and correct the owner before confirming.

### Mixed follow-up correction

High severity in `lib/ai/pipeline.ts`. In the deployed e9c8db2 festival poster trial, an undecided reply closed zero questions. The next message gave a maximum budget and a date. A possible date conflict left both questions open even though the price was supported. The pipeline used a single conflict flag for the entire response.

The follow-up patch asks for independent price and date verdicts when the corresponding term is present. During a conflict, settlement requires an answer verdict, a verified mandatory term and no conflict in that term’s category. Other ambiguous links stay open. The clarification prompt distinguishes missing information from incompatible instructions. The mixed-reply regression in `tests/integration/pipeline.test.ts` checks that a page-count dispute remains open while the separate budget settles. False conflict flags and missed decisions remain possible.

The e9c8db2 browser run passed 21 checks locally and 21 against the deployment, with one duplicate accessibility check skipped per run. The real AI trial above was separate from these automated checks. Historical reply scores belong to the earlier engine and have not been reattributed to this patch.
