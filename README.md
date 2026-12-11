# BriefReady

**From vague client requests to verified project briefs.**

BriefReady is an evidence-driven project scope review workspace for freelancers, designers, and small software teams. Paste an unstructured client email, chat message, or discovery note, and BriefReady separates **Confirmed requirements**, **Unclear wording**, and **Missing decisions**, cites exact UTF-16 phrases from the original request, generates a confirmed-only deliverables checklist, and prioritises plain-language questions to send to the client — without presenting AI assumptions as confirmed facts.

No user accounts or external business integrations are required.

## Key Capabilities

1. **Privacy Shield (Local-First Redaction):** Auto-detects emails, phone numbers, API keys, and credential-bearing URLs in the browser, lets users add manual redactions or edit the payload before AI transmission, and keeps the original message and restoration map strictly on device.
2. **EvidenceLock (Hybrid Requirement Compiler):** Combines structured extraction (`gemini-3.5-flash-lite` + Zod v4 `z.toJSONSchema`), deterministic server-side checks (exact UTF-16 character offsets, bound comparators such as *up to / at least / around*, numeric & currency consistency, unstated vendor blocking, exclusion/optional/conditional preservation), and single-pass batched semantic verification (`gemini-decision-1`, 0 output tokens).
3. **ScopeGap Intelligence:** Context-aware ambiguity detection (protecting proper-noun feature names like *"Fast Checkout"*), 5 modular domain profiles (`Website`, `E-Commerce`, `Mobile`, `Design`, `General`) with negative-relevance suppression, and explainable question priority ranking.
4. **Clarification Loop & Scope Guardian:** Interactive plain-language answers with explicit author provenance (`Client reply` vs. `Proposed by you`), before/after diff previews, full Undo/Redo, and follow-up scope-creep detection with polite change-request reply drafts.
5. **Deterministic Brief & Deliverables Editor:** Single source of truth across editable brief, confirmed-only deliverables checklist, Developer vs. Client Responsibility Tracker, weighted blocker-gated Scope Readiness Meter, Markdown export, clipboard copy, and print view.
6. **On-device fallback:** Manual review and recoverable AI outages use a local parser to suggest source-linked deliverables, budgets, deadlines and vague wording. A reviewer confirms suggestions before they appear in the checklist. When IndexedDB is blocked, opt-in drafts remain available in the current tab until reload.

## Tech Stack

* **Full-Stack Framework:** Next.js (App Router), React, strict TypeScript
* **Styling & Interaction:** Tailwind CSS v4, Lucide icons, Motion (critically damped springs + reduced-motion/transparency/contrast accessibility)
* **AI & Verification:** `@google/genai` (`gemini-3.5-flash-lite` primary, `gemini-3.1-flash-lite` fallback) + Gemini Decisions API (`gemini-decision-1` over `/v1beta/decisions`)
* **Validation & Local Storage:** Zod v4, Browser IndexedDB (opt-in local draft saving)
* **Testing:** Vitest (unit & mocked integration), Playwright (browser E2E)

## Running Locally

```bash
# 1. Install dependencies from lockfile
npm install

# 2. Configure your server-side Gemini API key (free tier supported)
cp .env.example .env.local
# Edit .env.local and set GEMINI_API_KEY=<your key>

# 3. Start development server
npm run dev

# 4. Run checks & production build
npm run typecheck
npm test
npm run build
npm run start
```

After building, run `npx playwright install firefox webkit` and `npm run test:e2e` with desktop Chrome installed. Playwright starts the production server on port 3187. The suite checks keyboard navigation, clipboard fallback, blocked draft storage, offline manual entry and automated accessibility rules.

The evaluation page includes release results and a historical first-run audit of ten adapted public freelance requests. Frozen inputs and expected deliverables are in `tests/benchmark/public-briefs.json`. The scored outputs in `lib/benchmark/public-briefs-results.json` use one-based indices into each case's expected objectives and predictions. The recorded sample used the baseline AI pipeline from commit `5b0a942`. Independent human grading is pending.

Open [http://localhost:3000](http://localhost:3000).

## Disclosure & Team

* **Team:** Marvel (Solo entry — Vikram Kadam)
* **Event:** CodeEncoders Hackathon (We Code Coders)
* **AI Assistance Disclosure:** OpenAI Codex and Google Gemini (Antigravity) assisted with architecture planning, TypeScript implementation, test authoring, and documentation review during the authorised build window. The test suite includes deterministic provider doubles. The evaluation runners make live calls when a server key is available. Independent human grading is pending.

## Running the live evaluation

Use Node 24 with the checked-in lockfile. After `npm ci`, run the following from the repository root with the Gemini key in the ignored local environment file.

```sh
npx tsx --env-file=.env tests/benchmark/run-public-briefs.ts
npx tsx --env-file=.env tests/benchmark/run-public-briefs.ts --frozen
npx tsx --env-file=.env tests/benchmark/run-starter-bench.ts
```

Results are written under `test-results/`. The starter benchmark includes a separate plain-prompt baseline. The two extraction models share a 20-second budget, with another five seconds reserved for verification. A rate-limit response ends the request. After a provider failure a loaded browser can still review source-linked local suggestions. A fresh offline page load requires a network connection.

## Round 3 commitments

1. Freeze the 100-case benchmark and obtain independent human labels for ownership, evidence and scope.
2. Rank questions by decision dependencies and measure how many replies are needed to produce an estimate.
3. Add a persistent, source-linked multi-reply change history with explicit supersession and conflict resolution.

## Release evidence

The external regression run on engine commit `dd3fc2f` completed 5/10 requests on the first model and 9/10 including fallback. It recovered 31/37 expected objectives. Of 39 confirmed mandatory statements, 38 had supported scope and 32 also had the correct actor. Across all ten attempts, median latency was 6.60 seconds and p95 was 12.27 seconds. These small, AI-assisted results fall short of the first-attempt, strict precision and recall targets.

See [the issue register](RELEASE-AUDIT.md), [scored release outputs](lib/benchmark/round2-external-final.json) and [the public reliability page](https://briefready-beige.vercel.app/evaluation). The published app displays its own deployment commit. Documentation and evidence commits can follow the evaluated engine commit.
