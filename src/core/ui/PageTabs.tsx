import Link from "next/link";
import { formatCount } from "../format/format-number";
import { cn } from "./cn";

export type PageTab = {
  key: string;
  label: string;
  href: string;
  /** How many items the page holds, shown next to the name. */
  count?: number;
};

/**
 * Tabs that are pages: each one is a link to its own address, so the browser's Back button, a
 * bookmark and a refresh all keep the tab. The page says which one is `current`. (Tabs is for
 * filtering in place, with buttons.)
 */
export function PageTabs({
  label,
  tabs,
  current,
}: {
  /** What the tabs switch between, for screen readers. */
  label: string;
  tabs: readonly PageTab[];
  current: string;
}) {
  return (
    <nav aria-label={label} className="border-b border-line">
      <ul className="flex flex-wrap gap-x-5">
        {tabs.map((tab) => {
          const selected = tab.key === current;
          return (
            <li key={tab.key}>
              <Link
                href={tab.href}
                aria-current={selected ? "page" : undefined}
                className={cn(
                  "-mb-px inline-flex items-center gap-2 border-b-2 px-1 py-3 text-sm font-medium",
                  selected
                    ? "border-brand font-semibold text-brand"
                    : "border-transparent text-muted hover:text-foreground",
                )}
              >
                {tab.label}
                {tab.count !== undefined && (
                  <span className="rounded-full bg-surface-subtle px-2 text-xs font-semibold text-muted">
                    {formatCount(tab.count)}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
