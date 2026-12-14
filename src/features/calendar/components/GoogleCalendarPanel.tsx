"use client";

import { CalendarPlus, RefreshCw, Trash2, Unplug } from "lucide-react";
import { useState } from "react";
import { Alert, Button } from "@/src/core/ui";
import type {
  CalendarCallbackResult,
  CalendarStatusDto,
  RemoveEventsResultDto,
  SyncResultDto,
} from "../schemas/calendar.schemas";

/** What the last Sync or Remove did, to tell the person. */
export type CalendarOutcome =
  | { kind: "sync"; result: SyncResultDto }
  | { kind: "remove"; result: RemoveEventsResultDto };

/** Which action is on its way to the server (its button shows a spinner, every button waits). */
export type CalendarBusy = "connect" | "sync" | "remove" | "disconnect" | null;

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

/** The message for the page the person comes back to from Google's consent screen. */
function ReturnNotice({ returned }: { returned: CalendarCallbackResult }) {
  switch (returned) {
    case "connected":
      return <Alert tone="success" title="Google Calendar connected." />;
    case "denied":
      return (
        <Alert tone="info" title="Nothing was connected">
          You chose not to allow access to your Google Calendar.
        </Alert>
      );
    case "no_calendar_access":
      return (
        <Alert tone="warning" title="Calendar access was not allowed">
          Connect again and tick the box that lets EventSphere see and edit
          events in your calendar.
        </Alert>
      );
    case "failed":
      return (
        <Alert tone="error" title="We could not connect Google Calendar">
          Nothing was saved. Try again in a moment.
        </Alert>
      );
  }
}

function OutcomeNotice({ outcome }: { outcome: CalendarOutcome }) {
  if (outcome.kind === "remove") {
    const { removed, failed } = outcome.result;
    return (
      <>
        <Alert
          tone="success"
          title={`Removed ${plural(removed, "event", "events")} from your Google Calendar.`}
        />
        {failed > 0 && (
          <Alert tone="warning">
            {plural(failed, "event", "events")} could not be removed. Try again.
          </Alert>
        )}
      </>
    );
  }
  const { created, updated, removed, failed } = outcome.result;
  return (
    <>
      <Alert
        tone="success"
        title={`Synced: ${created} added, ${updated} updated, ${removed} removed.`}
      />
      {failed > 0 && (
        <Alert tone="warning">
          {plural(failed, "session", "sessions")} could not be synced. Try again
          to retry them.
        </Alert>
      )}
    </>
  );
}

/**
 * The Google Calendar part of the export card: connect, sync, remove, disconnect. It only shows
 * what it is given and asks its parent to act, so it is tested without the network.
 */
export function GoogleCalendarPanel({
  status,
  isLoading,
  loadFailed,
  offline = false,
  onRetry,
  returned,
  busy,
  outcome,
  actionError,
  onConnect,
  onSync,
  onRemove,
  onDisconnect,
}: {
  /** Undefined until the first answer. */
  status: CalendarStatusDto | undefined;
  isLoading: boolean;
  loadFailed: boolean;
  /** There is no connection: a failed status check is then "needs a connection", not an error. */
  offline?: boolean;
  onRetry: () => void;
  /** How the person's trip to Google ended, when they just came back. */
  returned: CalendarCallbackResult | null;
  busy: CalendarBusy;
  outcome: CalendarOutcome | null;
  /** Why the last action failed. */
  actionError?: string;
  onConnect: () => void;
  onSync: () => void;
  onRemove: () => void;
  onDisconnect: () => void;
}) {
  const [confirmingDisconnect, setConfirmingDisconnect] = useState(false);
  const waiting = busy !== null;

  const connectButton = (label: string) => (
    <Button
      variant={status?.connected ? "primary" : "secondary"}
      fullWidth
      isPending={busy === "connect"}
      disabled={waiting}
      onClick={onConnect}
    >
      <CalendarPlus aria-hidden="true" className="size-4" />
      {label}
    </Button>
  );

  let body;
  if (isLoading) {
    body = (
      <p role="status" className="text-sm text-muted">
        Checking Google Calendar…
      </p>
    );
  } else if ((loadFailed || !status) && offline) {
    // Not an error: nothing is wrong with Google Calendar, there is just no connection.
    body = (
      <p role="status" className="text-sm text-muted">
        You&apos;re offline. Google Calendar needs a connection.
      </p>
    );
  } else if (loadFailed || !status) {
    body = (
      <Alert tone="error" title="We could not check Google Calendar">
        <Button variant="secondary" onClick={onRetry} className="mt-2">
          Try again
        </Button>
      </Alert>
    );
  } else if (!status.connected) {
    body = (
      <div className="space-y-1.5">
        {connectButton("Connect Google Calendar")}
        <p className="text-xs text-muted">
          You choose your Google account and allow EventSphere to add events to
          your calendar. You can disconnect at any time.
        </p>
      </div>
    );
  } else {
    const needsReconnect = status.status === "needs_reconnect";
    body = (
      <div className="space-y-3">
        <p className="text-sm">
          Connected as <strong>{status.googleEmail}</strong>
        </p>
        {needsReconnect ? (
          <>
            <Alert tone="warning" title="Connect Google Calendar again">
              Google no longer accepts the connection. Access was removed or it
              expired. Your agenda is not affected.
            </Alert>
            {connectButton("Reconnect Google Calendar")}
          </>
        ) : (
          <div className="space-y-2">
            <Button
              fullWidth
              isPending={busy === "sync"}
              disabled={waiting}
              onClick={onSync}
            >
              <RefreshCw aria-hidden="true" className="size-4" />
              {busy === "sync" ? "Syncing…" : "Sync to Google Calendar"}
            </Button>
            <Button
              variant="secondary"
              fullWidth
              isPending={busy === "remove"}
              disabled={waiting}
              onClick={onRemove}
            >
              <Trash2 aria-hidden="true" className="size-4" />
              Remove events from calendar
            </Button>
          </div>
        )}

        {confirmingDisconnect ? (
          <div className="space-y-2 rounded-md border border-line p-3">
            <p className="text-sm">
              Disconnect Google Calendar? Events already in your calendar stay
              there. Remove them first if you want them gone.
            </p>
            <div className="flex gap-2">
              <Button
                variant="danger"
                className="px-3 py-1.5"
                isPending={busy === "disconnect"}
                disabled={waiting}
                onClick={() => {
                  onDisconnect();
                  setConfirmingDisconnect(false);
                }}
              >
                Disconnect
              </Button>
              <Button
                variant="secondary"
                className="px-3 py-1.5"
                disabled={waiting}
                onClick={() => setConfirmingDisconnect(false)}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <Button
            variant="secondary"
            fullWidth
            disabled={waiting}
            onClick={() => setConfirmingDisconnect(true)}
          >
            <Unplug aria-hidden="true" className="size-4" />
            Disconnect
          </Button>
        )}
      </div>
    );
  }

  return (
    <div aria-label="Google Calendar" role="group" className="space-y-3">
      {returned && <ReturnNotice returned={returned} />}
      {outcome && <OutcomeNotice outcome={outcome} />}
      {actionError && (
        <Alert tone="error" title="That did not work">
          {actionError}
        </Alert>
      )}
      {body}
    </div>
  );
}
