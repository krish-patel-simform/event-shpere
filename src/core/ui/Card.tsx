import { useId, type ReactNode } from "react";
import { cn } from "./cn";

type CardProps = {
  /** The card's heading; also names the card for screen readers. */
  title?: string;
  /** One line of help under the heading. */
  description?: ReactNode;
  /** Goes on the right of the heading (a link or a button). */
  action?: ReactNode;
  /** No padding around the content, for a table that runs edge to edge. */
  flush?: boolean;
  /**
   * Stretch to the height of the row the card sits in, and let the content below the heading grow
   * to fill the card (a flex column). For two cards side by side where one is taller: the shorter
   * one would otherwise end early and leave an empty gap under it.
   */
  fill?: boolean;
  className?: string;
  children: ReactNode;
};

/** A bordered box with an optional heading row: the building block of the detail pages. */
export function Card({
  title,
  description,
  action,
  flush = false,
  fill = false,
  className,
  children,
}: CardProps) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={title ? titleId : undefined}
      className={cn(
        "rounded-lg border border-line bg-surface",
        // Only an edge-to-edge table needs its corners clipped. Clipping every card would cut
        // off a dropdown list that opens past the card's bottom edge.
        flush && "overflow-hidden",
        fill && "flex h-full flex-col",
        className,
      )}
    >
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2 id={titleId} className="font-semibold">
              {title}
            </h2>
            {description && <p className="text-sm text-muted">{description}</p>}
          </div>
          {action}
        </div>
      )}
      <div
        className={cn(!flush && "p-5", fill && "flex min-h-0 flex-1 flex-col")}
      >
        {children}
      </div>
    </section>
  );
}
