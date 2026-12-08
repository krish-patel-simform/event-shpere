import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/src/core/ui";
import { LEGAL_APP_NAME, LEGAL_ROUTES } from "../constants";

type LegalPageProps = {
  title: string;
  /** ISO date (yyyy-mm-dd) the wording last changed. */
  lastUpdated: string;
  /** The short promise under the title, in plain words. */
  summary: string;
  children: ReactNode;
};

// A fixed year, like the auth footer: reading the clock in a static page is not allowed here.
const COPYRIGHT_YEAR = 2026;

const dateFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "long",
  timeZone: "UTC",
});

/**
 * The frame of the privacy and terms pages: public (no login, no app menu), readable width, one
 * h1. The pages are static, so Google's reviewer and a logged-out visitor see the same thing.
 */
export function LegalPage({
  title,
  lastUpdated,
  summary,
  children,
}: LegalPageProps) {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-5 py-4">
          <Link href="/" aria-label={`${LEGAL_APP_NAME} home`}>
            <Logo />
          </Link>
          <nav aria-label="Legal" className="flex gap-4 text-sm">
            <Link href={LEGAL_ROUTES.privacy} className="text-link underline">
              Privacy
            </Link>
            <Link href={LEGAL_ROUTES.terms} className="text-link underline">
              Terms
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-10">
        <h1 className="text-3xl font-semibold">{title}</h1>
        <p className="mt-2 text-sm text-muted">
          Last updated{" "}
          <time dateTime={lastUpdated}>
            {dateFormat.format(new Date(lastUpdated))}
          </time>
        </p>
        <p className="mt-6 rounded-md border border-line bg-surface-subtle p-4">
          {summary}
        </p>
        <div className="mt-8 space-y-10">{children}</div>
      </main>

      <footer className="border-t border-line">
        <p className="mx-auto max-w-3xl px-5 py-5 text-sm text-muted">
          © {COPYRIGHT_YEAR} {LEGAL_APP_NAME}
        </p>
      </footer>
    </div>
  );
}

/** One numbered-looking block: an h2 and its text. `id` lets a link jump straight to it. */
export function LegalSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="space-y-3">
      <h2 id={id} className="text-xl font-semibold">
        {title}
      </h2>
      <div className="space-y-3 leading-relaxed [&_a]:text-link [&_a]:underline [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1 [&_ul]:space-y-1.5">
        {children}
      </div>
    </section>
  );
}
