import { cn } from "./cn";

type ListSkeletonProps = {
  /** What is loading, e.g. "Loading payouts". It names the region for screen readers. */
  label: string;
  /** How many placeholder rows. */
  rows: number;
  /** One class string per placeholder cell of a row (its height and width), left to right. */
  cells: readonly string[];
};

/** The pulsing placeholder rows of a list that is loading. */
export function ListSkeleton({ label, rows, cells }: ListSkeletonProps) {
  return (
    <div role="status" aria-label={label} className="divide-y divide-line">
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className="flex animate-pulse gap-4 px-5 py-4">
          {cells.map((cell, index) => (
            <div
              key={index}
              className={cn("rounded bg-surface-subtle", cell)}
            />
          ))}
        </div>
      ))}
      <p className="sr-only">{label}…</p>
    </div>
  );
}
