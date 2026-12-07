import { Badge } from "@/src/core/ui";

// "live" is the old sample screens' word for "open" (the API and the design say open).
type PollBadgeStatus = "draft" | "open" | "live" | "closed";

const BADGES: Record<
  PollBadgeStatus,
  { label: string; tone: "success" | "neutral" | "brand" }
> = {
  open: { label: "Open", tone: "success" },
  live: { label: "Live", tone: "success" },
  draft: { label: "Draft", tone: "neutral" },
  closed: { label: "Closed", tone: "brand" },
};

/** The status is always written out; the colour only backs it up. */
export function PollStatusBadge({ status }: { status: PollBadgeStatus }) {
  const { label, tone } = BADGES[status];
  return (
    <Badge tone={tone}>
      {(status === "live" || status === "open") && (
        <span
          aria-hidden="true"
          className="size-1.5 rounded-full bg-success motion-safe:animate-pulse"
        />
      )}
      {label}
    </Badge>
  );
}
