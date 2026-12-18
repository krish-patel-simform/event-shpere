"use client";

import { BellRing } from "lucide-react";
import { useLayoutEffect, useState } from "react";
import { Alert, Button, RefreshButton, StateMessage } from "@/src/core/ui";
import { useDiscardNotificationDeadLetter } from "../hooks/useDiscardNotificationDeadLetter";
import { useGetNotificationDeadLetterList } from "../hooks/useGetNotificationDeadLetterList";
import { useRetryNotificationDeadLetter } from "../hooks/useRetryNotificationDeadLetter";
import type {
  GetNotificationDeadLettersQuery,
  NotificationDeadLetterDto,
} from "../schemas/notification-dead-letter.schema";
import { failureChannelLabel } from "../utils/notification-failure-display";
import { DiscardNotificationFailureDialog } from "./DiscardNotificationFailureDialog";
import { NotificationFailuresTable } from "./NotificationFailuresTable";

const PAGE_SIZE = 10;

type Channel = GetNotificationDeadLettersQuery["channel"];

const FILTERS: { label: string; value: Channel }[] = [
  { label: "All", value: undefined },
  { label: "In-app", value: "in_app" },
  { label: "Push", value: "push" },
];

/**
 * The admin's Notification failures page: the in-app and push notifications that failed every
 * automatic attempt and now wait in their dead letter queues
 * (GET /api/admin/notification-dead-letters), newest first. Each row can be retried or discarded.
 */
export function AdminNotificationFailures() {
  const [page, setPage] = useState(1);
  const [channel, setChannel] = useState<Channel>(undefined);
  const [notice, setNotice] = useState<{ title: string; text?: string } | null>(
    null,
  );
  const [discarding, setDiscarding] = useState<
    NotificationDeadLetterDto | undefined
  >(undefined);

  const failures = useGetNotificationDeadLetterList({
    page,
    pageSize: PAGE_SIZE,
    channel,
  });
  const retry = useRetryNotificationDeadLetter();
  const discard = useDiscardNotificationDeadLetter();

  // Leaving the page hides it (React <Activity>) instead of unmounting it, so an open dialog
  // would still be open when the admin comes back. Close it as the page is hidden.
  useLayoutEffect(() => () => setDiscarding(undefined), []);

  const chooseChannel = (next: Channel) => {
    setChannel(next);
    setPage(1);
  };

  const closeDialog = () => {
    discard.reset();
    setDiscarding(undefined);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Notification failures</h1>
          <p className="text-muted">
            In-app and push notifications that could not be delivered after
            every automatic attempt. Fix the cause, then retry one, or discard
            it. Only ids and a reason are shown, never the message.
          </p>
        </div>
        <RefreshButton
          onRefresh={() => void failures.refetch()}
          refreshing={failures.isFetching}
        />
      </header>

      <div role="group" aria-label="Channel" className="flex flex-wrap gap-2">
        {FILTERS.map((filter) => (
          <Button
            key={filter.label}
            variant={channel === filter.value ? "primary" : "secondary"}
            aria-pressed={channel === filter.value}
            onClick={() => chooseChannel(filter.value)}
          >
            {filter.label}
          </Button>
        ))}
      </div>

      {notice && (
        <div role="status">
          <Alert tone="success" title={notice.title}>
            {notice.text}
          </Alert>
        </div>
      )}
      {retry.isError && (
        <Alert tone="error" title="We couldn't retry this delivery">
          {retry.error.message}
        </Alert>
      )}

      <div className="overflow-hidden rounded-lg border border-line bg-surface">
        {failures.isPending ? (
          <div
            role="status"
            aria-label="Loading failed notifications"
            className="animate-pulse space-y-3 p-5 motion-reduce:animate-none"
          >
            <div className="h-5 rounded bg-surface-subtle" />
            <div className="h-5 w-11/12 rounded bg-surface-subtle" />
            <div className="h-5 w-3/4 rounded bg-surface-subtle" />
          </div>
        ) : failures.isError && !failures.data ? (
          <div className="p-5">
            <Alert
              tone="error"
              title="We couldn't load the failed notifications"
            >
              {failures.error.message}
              <Button
                variant="secondary"
                onClick={() => void failures.refetch()}
                className="mt-3"
              >
                Try again
              </Button>
            </Alert>
          </div>
        ) : failures.data.items.length === 0 && page > 1 ? (
          // The last row of this page was retried or discarded: go back to a page that exists.
          <StateMessage
            icon={BellRing}
            title="No more failed notifications"
            text="The notifications on this page were retried or discarded."
            action={
              <Button variant="secondary" onClick={() => setPage(1)}>
                Back to the first page
              </Button>
            }
          />
        ) : failures.data.items.length === 0 ? (
          <StateMessage
            icon={BellRing}
            title="No failed notifications"
            text="Every notification was delivered. Anything that fails all its attempts will show up here."
          />
        ) : (
          <NotificationFailuresTable
            failures={failures.data.items}
            total={failures.data.meta.total}
            page={page}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
            retrying={retry.isPending ? retry.variables : undefined}
            onRetry={(failure) => {
              retry.reset();
              setNotice(null);
              retry.mutate(
                {
                  channel: failure.channel,
                  notificationId: failure.notificationId,
                },
                {
                  onSuccess: () =>
                    setNotice({
                      title: "Queued for another attempt",
                      text: "If it fails again it will come back to this list.",
                    }),
                },
              );
            }}
            onDiscard={(failure) => {
              setNotice(null);
              setDiscarding(failure);
            }}
          />
        )}
      </div>

      <DiscardNotificationFailureDialog
        open={discarding !== undefined}
        channelLabel={discarding ? failureChannelLabel(discarding.channel) : ""}
        isPending={discard.isPending}
        error={discard.error?.message}
        onClose={closeDialog}
        onConfirm={() => {
          if (!discarding) return;
          discard.mutate(
            {
              channel: discarding.channel,
              notificationId: discarding.notificationId,
            },
            {
              onSuccess: () => {
                setNotice({ title: "Delivery discarded" });
                setDiscarding(undefined);
              },
            },
          );
        }}
      />
    </div>
  );
}
