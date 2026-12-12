import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Using BriefReady and protecting your data" };

export default function AboutPage() {
  return (
    <article className="mx-auto max-w-3xl space-y-5 text-sm leading-relaxed">
      <h1 className="font-display text-4xl font-semibold text-[var(--forest)]">How your project data is handled</h1>
      <section className="card-surface space-y-3 p-5">
        <h2 className="text-lg font-semibold">From message to brief</h2>
        <ol className="list-decimal space-y-2 pl-5">
          <li>Paste a request or import a text file. Choose <strong>Review privately without AI</strong> to work in this tab, or <strong>Create project brief</strong> to preview an AI request.</li>
          <li>Open a requirement to check its source. Confirm only work the client has agreed to. Local suggestions need your review.</li>
          <li>Copy the top client questions, then record replies as they arrive. Open <strong>Project brief</strong> anytime to edit, copy, download Markdown or print.</li>
        </ol>
      </section>
      <section className="space-y-2 rounded-xl bg-[var(--amber-bg)] p-5 text-[var(--amber-ink)]">
        <h2 className="text-lg font-semibold">Before using Gemini</h2>
        <p>Use a fictional example or remove all personal, sensitive and confidential information. Google may use inputs and outputs to improve its services. Human reviewers may read them.</p>
        <p>This unpaid demo is for professional users aged 18+ in supported locations outside the EEA, UK and Switzerland. See the <a className="underline" href="https://ai.google.dev/gemini-api/terms">Gemini API terms</a>.</p>
      </section>
      <section className="card-surface space-y-3 p-5">
        <h2 className="text-lg font-semibold">What leaves your browser?</h2>
        <p>Private review and the sample process your message locally after the page loads. A later AI check needs separate approval. The site still makes ordinary web requests to load pages.</p>
        <p>When you choose <strong>Send to Gemini</strong>, the approved text goes through our server to Google. This may include the entire original message. Masking looks for common patterns and can miss details. Check the preview and hide names or phrases yourself.</p>
        <p>Replies and scope checks can include earlier requirements, open questions, the project type, who wrote the message and reference IDs. Expand the preview to inspect the wording or turn off earlier context.</p>
        <h2 className="text-lg font-semibold">Keeping and deleting work</h2>
        <p>Save draft enables automatic updates in this browser. Drafts can contain original unmasked messages, replies and notes. Avoid saving on shared devices. If browser storage is blocked, a draft can disappear on reload. Export a copy before leaving.</p>
        <p>Choose New project, then My projects to delete one or all saved drafts. This does not erase downloaded copies, clipboard contents or information already sent to Google.</p>
      </section>
      <details className="card-surface space-y-2 p-5">
        <summary className="cursor-pointer font-semibold">How the checks work</summary>
        <p>The server checks quote locations against the submitted text and asks Gemini to compare structured requirements with their evidence. Verification can fail or misread ownership. Check the highlighted source before quoting a price.</p>
        <p>The brief uses the current revision. Confirmed mandatory items form the checklist. Optional work and pending proposals stay separate. Your edits to the overview and notes are included as written.</p>
        <Link href="/evaluation" className="underline">See reliability results</Link>
      </details>
      <Link href="/" className="inline-block font-semibold underline">Create a project brief</Link>
    </article>
  );
}
