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
6. **Graceful Manual Fallback:** If AI quotas are unavailable or the user prefers offline work, Manual Review mode preserves input and runs the entire workflow locally.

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

Open [http://localhost:3000](http://localhost:3000).

## Disclosure & Team

* **Team:** Marvel (Solo entry — Vikram Kadam)
* **Event:** CodeEncoders Hackathon (We Code Coders)
* **AI Assistance Disclosure:** OpenAI Codex and Google Gemini (Antigravity) assisted with architecture planning, TypeScript implementation, test authoring, and documentation review during the authorised build window. All model calls, verification logic, and live tests were executed and validated against real endpoints.
