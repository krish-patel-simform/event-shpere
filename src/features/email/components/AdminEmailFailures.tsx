"use client";

import { MailCheck } from "lucide-react";
import { useState } from "react";
import { Alert, Button, RefreshButton, StateMessage } from "@/src/core/ui";
import { useGetEmailDeadLetterList } from "../hooks/useGetEmailDeadLetterList";
import { EmailFailuresTable } from "./EmailFailuresTable";

const PAGE_SIZE = 10;

/**
 * The admin's Email failures page: the emails that failed every automatic attempt and now wait in
 * the dead letter queue (GET /api/admin/email-dead-letters), newest first. A row opens the email
 * where the admin can retry it or discard it.
 */
export function AdminEmailFailures() {
  const [page, setPage] = useState(1);
  const failures = useGetEmailDeadLetterList({ page, pageSize: PAGE_SIZE });

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Email failures</h1>
          <p className="text-muted">
            Emails that could not be delivered after every automatic attempt.
            Fix the cause, then retry one, or discard it.
          </p>
        </div>
        <RefreshButton
          onRefresh={() => void failures.refetch()}
          refreshing={failures.isFetching}
        />
      </header>

      <div className="overflow-hidden rounded-lg border border-line bg-surface">
        {failures.isPending ? (
          <div
            role="status"
            aria-label="Loading failed emails"
            className="animate-pulse space-y-3 p-5 motion-reduce:animate-none"
          >
            <div className="h-5 rounded bg-surface-subtle" />
            <div className="h-5 w-11/12 rounded bg-surface-subtle" />
            <div className="h-5 w-3/4 rounded bg-surface-subtle" />
          </div>
        ) : failures.isError && !failures.data ? (
          <div className="p-5">
            <Alert tone="error" title="We couldn't load the failed emails">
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
          // The last email of this page was retried or discarded: go back to a page that exists.
          <StateMessage
            icon={MailCheck}
            title="No more failed emails"
            text="The emails on this page were retried or discarded."
            action={
              <Button variant="secondary" onClick={() => setPage(1)}>
                Back to the first page
              </Button>
            }
          />
        ) : failures.data.items.length === 0 ? (
          <StateMessage
            icon={MailCheck}
            title="No failed emails"
            text="Every email was delivered. Anything that fails all its attempts will show up here."
          />
        ) : (
          <EmailFailuresTable
            failures={failures.data.items}
            total={failures.data.meta.total}
            page={page}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
          />
        )}
      </div>
    </div>
  );
}
