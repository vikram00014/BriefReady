import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "BriefReady | From Vague Requests to Verified Project Briefs",
  description:
    "Paste a messy client message and get an evidence-backed project brief separating confirmed requirements, unclear wording, missing decisions, and prioritised client questions.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="flex min-h-dvh flex-col">
        <a href="#main-content" className="skip-link visually-hidden">
          Skip to main content
        </a>

        <header className="sticky-chrome sticky top-0 z-30 border-b border-[var(--line-soft)]">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
            <Link
              href="/"
              className="flex items-baseline gap-2.5 text-[var(--deep)] no-underline"
            >
              <span className="font-editorial text-xl font-bold tracking-tight">
                Brief<span className="font-normal text-[#4b7862]">Ready</span>
              </span>
              <span className="hidden text-xs font-medium text-[var(--muted)] sm:inline">
                Evidence-backed scope review
              </span>
            </Link>

            <nav aria-label="Primary" className="flex items-center gap-1 sm:gap-2">
              <Link
                href="/"
                className="pressable inline-flex min-h-9 items-center rounded-md px-3 py-1.5 text-sm font-medium text-[var(--ink)] hover:bg-[var(--stone)]"
              >
                Workspace
              </Link>
              <Link
                href="/evaluation"
                className="pressable inline-flex min-h-9 items-center rounded-md px-3 py-1.5 text-sm font-medium text-[var(--muted)] hover:bg-[var(--stone)] hover:text-[var(--ink)]"
              >
                Benchmarks
              </Link>
              <Link
                href="/about"
                className="pressable inline-flex min-h-9 items-center rounded-md px-3 py-1.5 text-sm font-medium text-[var(--muted)] hover:bg-[var(--stone)] hover:text-[var(--ink)]"
              >
                Privacy &amp; Method
              </Link>
            </nav>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
          {children}
        </main>

        <footer className="border-t border-[var(--line-soft)] bg-[var(--stone)]/60 py-4 text-xs text-[var(--muted)]">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 sm:px-6">
            <p className="m-0">
              <strong>BriefReady</strong> — Never agree to a project you don&apos;t fully understand.
            </p>
            <p className="m-0">
              No login required · Originals stay in your browser · AI verification is decision-support, not legal advice.
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
