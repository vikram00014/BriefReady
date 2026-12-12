import type { Metadata } from "next";
import { Inter, Newsreader } from "next/font/google";
import Link from "next/link";
import { HeaderHelpMenu } from "@/components/ui/HeaderHelpMenu";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const newsreader = Newsreader({
  subsets: ["latin"],
  variable: "--font-serif",
  display: "swap",
  weight: ["500", "600"],
});

export const metadata: Metadata = {
  title: "BriefReady | Know What Your Client Really Wants",
  description:
    "Turn messy client messages into clear requirements, actionable client questions, and an editable project brief — without guessing.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${newsreader.variable}`}>
      <body className="flex min-h-dvh flex-col bg-[var(--canvas)] text-[var(--ink)]">
        <a href="#main-content" className="skip-link visually-hidden">
          Skip to main content
        </a>

        <header className="sticky-chrome sticky top-0 z-30 border-b border-[var(--mist-soft)]">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-1 sm:gap-4 px-4 py-3 sm:px-6">
            <Link
              href="/"
              className="group flex items-center gap-2.5 text-[var(--forest)] no-underline"
            >
              {/* Distinctive geometric BriefReady mark */}
              <span
                aria-hidden="true"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--forest)] text-white shadow-xs transition-transform duration-150 group-hover:scale-[1.03]"
              >
                <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <path d="M7 4h7l4 4v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="m9.5 13.5 2 2 4-4.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
              <span className="font-display text-[1.35rem] font-semibold tracking-tight text-[var(--forest)]">
                Brief<span className="font-normal text-[var(--emerald)]">Ready</span>
              </span>
            </Link>

            <nav aria-label="Primary" className="flex items-center gap-1.5 sm:gap-2">
              <Link
                href="/"
                className="pressable inline-flex min-h-9 items-center rounded-lg px-3 py-1.5 text-sm font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
              >
                Workspace
              </Link>
              <HeaderHelpMenu />
            </nav>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-7 sm:px-6 sm:py-9">
          {children}
        </main>

        <footer className="border-t border-[var(--mist-soft)] bg-[var(--surface)]/80 py-4 text-xs text-[var(--muted)]">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6">
            <p className="m-0">
              <strong className="font-semibold text-[var(--ink)]">BriefReady</strong> · No account required · You control your data
            </p>
            <div className="flex items-center gap-4">
              <Link href="/about" target="_blank" rel="noopener noreferrer" prefetch={false} className="text-[var(--muted)] hover:text-[var(--forest)]">
                Privacy &amp; how it works
              </Link>
              <Link href="/evaluation" target="_blank" rel="noopener noreferrer" prefetch={false} className="text-[var(--muted)] hover:text-[var(--forest)]">
                Reliability &amp; testing
              </Link>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
