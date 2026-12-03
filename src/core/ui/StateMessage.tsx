import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "./cn";

type StateMessageProps = {
  icon: LucideIcon;
  title: string;
  text: string;
  /** A button under the text, e.g. "Try again" or "Clear filters". */
  action?: ReactNode;
  /** Extra classes, e.g. a border and a background when the message stands alone, not in a card. */
  className?: string;
};

/** The centered message of an empty or failed list: an icon, a title, one sentence, and an optional action. */
export function StateMessage({
  icon: Icon,
  title,
  text,
  action,
  className,
}: StateMessageProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-2 px-5 py-12 text-center",
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-8 text-brand" />
      <p className="text-base font-semibold">{title}</p>
      <p className="max-w-md text-muted">{text}</p>
      {action}
    </div>
  );
}
