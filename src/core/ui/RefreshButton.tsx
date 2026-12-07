import { RefreshCw } from "lucide-react";
import { Button } from "./Button";

/**
 * "Refresh" for a screen that reads live figures. While it runs the button shows a spinner and is
 * off, so a second click cannot start another read; the screen shows its skeleton meanwhile.
 */
export function RefreshButton({
  onRefresh,
  refreshing,
}: {
  onRefresh: () => void;
  refreshing: boolean;
}) {
  return (
    <Button variant="secondary" onClick={onRefresh} isPending={refreshing}>
      {!refreshing && <RefreshCw aria-hidden="true" className="size-4" />}
      {refreshing ? "Refreshing…" : "Refresh"}
    </Button>
  );
}
