"use client";

import { useState } from "react";
import { useIsOffline } from "@/src/core/network/use-is-offline";
import { useConnectGoogleCalendar } from "../hooks/useConnectGoogleCalendar";
import { useDisconnectGoogleCalendar } from "../hooks/useDisconnectGoogleCalendar";
import { useGetCalendarStatus } from "../hooks/useGetCalendarStatus";
import { useReadCalendarReturn } from "../hooks/useReadCalendarReturn";
import { useRemoveGoogleCalendarEvents } from "../hooks/useRemoveGoogleCalendarEvents";
import { useSyncAgendaToGoogle } from "../hooks/useSyncAgendaToGoogle";
import {
  GoogleCalendarPanel,
  type CalendarBusy,
  type CalendarOutcome,
} from "./GoogleCalendarPanel";

/**
 * Google Calendar for My agenda: reads the connection and runs connect, sync, remove and
 * disconnect through the API. It needs a <Suspense> above it (the return message reads the
 * address) and a QueryClientProvider.
 */
export function GoogleCalendarSection() {
  const status = useGetCalendarStatus();
  // The same fact as the offline banner and the disabled buttons elsewhere.
  const offline = useIsOffline();
  const connect = useConnectGoogleCalendar();
  const sync = useSyncAgendaToGoogle();
  const remove = useRemoveGoogleCalendarEvents();
  const disconnect = useDisconnectGoogleCalendar();
  const returnedFromGoogle = useReadCalendarReturn();

  const [outcome, setOutcome] = useState<CalendarOutcome | null>(null);
  // The "just came back from Google" message goes away as soon as the person does something.
  const [returnedSeen, setReturnedSeen] = useState(false);

  const busy: CalendarBusy =
    connect.isPending || connect.isSuccess
      ? "connect"
      : sync.isPending
        ? "sync"
        : remove.isPending
          ? "remove"
          : disconnect.isPending
            ? "disconnect"
            : null;

  // Only the newest failure is shown: starting any action clears the others.
  const actionError =
    connect.error?.message ??
    sync.error?.message ??
    remove.error?.message ??
    disconnect.error?.message;

  function begin() {
    setOutcome(null);
    setReturnedSeen(true);
    connect.reset();
    sync.reset();
    remove.reset();
    disconnect.reset();
  }

  return (
    <GoogleCalendarPanel
      status={status.data}
      isLoading={status.isPending}
      loadFailed={status.isError}
      offline={offline}
      onRetry={() => void status.refetch()}
      returned={returnedSeen ? null : returnedFromGoogle}
      busy={busy}
      outcome={outcome}
      actionError={actionError}
      onConnect={() => {
        begin();
        connect.mutate();
      }}
      onSync={() => {
        begin();
        sync.mutate(undefined, {
          onSuccess: (result) => setOutcome({ kind: "sync", result }),
        });
      }}
      onRemove={() => {
        begin();
        remove.mutate(undefined, {
          onSuccess: (result) => setOutcome({ kind: "remove", result }),
        });
      }}
      onDisconnect={() => {
        begin();
        disconnect.mutate();
      }}
    />
  );
}
