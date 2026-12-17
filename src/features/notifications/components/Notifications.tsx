"use client";

import { CheckCheck } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import {
  Alert,
  Button,
  NumberedPagination,
  Tabs,
  tabId,
  type Tab,
} from "@/src/core/ui";
import { useHasPermission } from "@/src/features/auth";
import { useGetNotificationList } from "../hooks/useGetNotificationList";
import { useGetUnreadNotificationCount } from "../hooks/useGetUnreadNotificationCount";
import { useMarkAllNotificationsRead } from "../hooks/useMarkAllNotificationsRead";
import { useMarkNotificationRead } from "../hooks/useMarkNotificationRead";
import {
  NOTIFICATION_PAGE_SIZES,
  notificationTypeSchema,
  type NotificationFilter,
} from "../schemas/notification.schema";
import { NOTIFICATION_PREFERENCES } from "../utils/notification-preferences";
import { NOTIFICATION_TYPE_LABELS } from "../utils/notification-registry";
import { NotificationList } from "./NotificationList";
import { NotificationPreferences } from "./NotificationPreferences";
import {
  NotificationsEmpty,
  NotificationsError,
  NotificationsSkeleton,
} from "./NotificationStates";

const TABS: Tab<NotificationFilter>[] = [
  { key: "all", label: "All" },
  { key: "unread", label: "Unread", tone: "brand" },
  ...notificationTypeSchema.options.map((type) => ({
    key: type,
    label: NOTIFICATION_TYPE_LABELS[type],
  })),
];

/**
 * The notification center, the same page for every role: the list in day sections with an unread
 * marker, the All / Unread / one tab per type, pages, "Mark all as read" and, with
 * NOTIFICATION_MANAGE, the delivery preferences (not saveable yet, marked as such). The list and
 * the unread count come from the API; a new tab or page shows the skeleton, never the old rows.
 */
export function Notifications({ now }: { now?: string }) {
  const panelId = useId();
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(NOTIFICATION_PAGE_SIZES[0]);

  const canManage = useHasPermission("NOTIFICATION_MANAGE");

  const list = useGetNotificationList({ filter, page, pageSize });
  const unreadCount = useGetUnreadNotificationCount();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();

  const unread = unreadCount.data?.count;
  const items = list.data?.items ?? [];
  // The time for "2 hours ago": when the list was read, so the text matches what was fetched.
  const reference = now ?? new Date(list.dataUpdatedAt).toISOString();

  function changeFilter(next: NotificationFilter) {
    setFilter(next);
    setPage(1);
  }

  return (
    <PageFrame
      summary={
        unread === undefined ? null : (
          <p role="status" className="mt-1 text-sm font-medium">
            {unread === 0
              ? "You're all caught up."
              : `${unread} unread ${unread === 1 ? "notification" : "notifications"}`}
          </p>
        )
      }
      actions={
        <Button
          variant="secondary"
          onClick={() => markAllRead.mutate()}
          disabled={!unread || markAllRead.isPending}
        >
          <CheckCheck aria-hidden="true" className="size-4" />
          Mark all as read
        </Button>
      }
    >
      {(markRead.isError || markAllRead.isError) && (
        <Alert tone="error" title="We couldn't update your notifications">
          Please try again.
        </Alert>
      )}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-4">
          <Tabs
            label="Filter notifications"
            tabs={TABS}
            counts={unread === undefined ? {} : { unread }}
            value={filter}
            onChange={changeFilter}
            panelId={panelId}
          />
          <div
            role="tabpanel"
            id={panelId}
            aria-labelledby={tabId(panelId, filter)}
          >
            {list.isPending ? (
              <NotificationsSkeleton />
            ) : list.isError ? (
              <NotificationsError onRetry={() => void list.refetch()} />
            ) : items.length === 0 ? (
              <NotificationsEmpty
                kind={
                  filter === "all"
                    ? "none"
                    : filter === "unread"
                      ? "unread"
                      : "category"
                }
              />
            ) : (
              <div className="overflow-hidden rounded-lg border border-line bg-surface">
                <NotificationList
                  notifications={items}
                  now={reference}
                  idPrefix={panelId}
                  onMarkAsRead={(id) => markRead.mutate(id)}
                />
                <NumberedPagination
                  page={page}
                  pageSize={pageSize}
                  total={list.data.meta.total}
                  itemCount={items.length}
                  onPageChange={setPage}
                  onPageSizeChange={(size) => {
                    setPageSize(size);
                    setPage(1);
                  }}
                  pageSizes={NOTIFICATION_PAGE_SIZES}
                />
              </div>
            )}
          </div>
        </div>
        {canManage && (
          <NotificationPreferences preferences={NOTIFICATION_PREFERENCES} />
        )}
      </div>
    </PageFrame>
  );
}

/** The title and the actions, shared by the loading, error and loaded views. */
function PageFrame({
  actions,
  summary,
  children,
}: {
  actions?: ReactNode;
  summary?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Notifications</h1>
          <p className="text-muted">
            Updates and activity that need your attention.
          </p>
          {summary}
        </div>
        {actions}
      </div>
      {children}
    </div>
  );
}
