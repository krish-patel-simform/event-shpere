"use client";

import { RotateCw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useState, type ReactNode } from "react";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { formatDate } from "@/src/core/format/format-date";
import {
  Alert,
  Badge,
  Breadcrumb,
  Button,
  buttonStyles,
  Card,
  DescriptionList,
  type BreadcrumbItem,
} from "@/src/core/ui";
import { USER_ROUTES } from "@/src/features/users";
import { useDiscardEmailDeadLetter } from "../hooks/useDiscardEmailDeadLetter";
import { useGetEmailDeadLetter } from "../hooks/useGetEmailDeadLetter";
import { useRetryEmailDeadLetter } from "../hooks/useRetryEmailDeadLetter";
import { EMAIL_ROUTES } from "../routes";
import type { EmailDeadLetterDetailDto } from "../schemas/email-dead-letter.schemas";
import { emailTypeLabel, isLinkExpired } from "../utils/email-failure-display";
import { DiscardEmailFailureDialog } from "./EmailFailureDialogs";

const FAILURES_CRUMB: BreadcrumbItem = {
  label: "Email failures",
  href: EMAIL_ROUTES.failures,
};

/** What the admin already did with this email: it has left the queue, so there is nothing to load. */
type Outcome = "retried" | "discarded" | null;

/**
 * The admin's page for one failed email: what it is, why it failed, how often it was tried, and
 * the two things an admin can do with it (retry it, or discard it). It loads the email from
 * GET /api/admin/email-dead-letters/[id]. The one-time link inside the email is never shown.
 */
export function EmailFailureDetail({ jobId }: { jobId: string }) {
  const [outcome, setOutcome] = useState<Outcome>(null);
  const detail = useGetEmailDeadLetter(jobId, outcome === null);

  // Leaving the page hides it (React <Activity>) instead of unmounting it, so the result of an
  // earlier retry would still show when the admin opens another email. Forget it as it is hidden.
  useLayoutEffect(() => () => setOutcome(null), []);

  // After a retry or a discard the email is gone from the queue: show the result, not a 404.
  if (outcome === "retried") {
    return (
      <PageFrame crumb="Retry queued">
        <Alert tone="success" title="The email was sent back to the queue">
          It is delivered in a moment. If it fails again it comes back to the
          list, and you can retry it once more.
          <Link
            href={EMAIL_ROUTES.failures}
            className={buttonStyles({ variant: "secondary" }) + " mt-3"}
          >
            Back to email failures
          </Link>
        </Alert>
      </PageFrame>
    );
  }

  if (detail.isPending) {
    return (
      <PageFrame crumb="Email">
        <div
          role="status"
          aria-label="Loading failed email"
          className="animate-pulse space-y-4 motion-reduce:animate-none"
        >
          <div className="h-48 rounded-lg bg-surface-subtle" />
          <div className="h-24 rounded-lg bg-surface-subtle" />
        </div>
      </PageFrame>
    );
  }

  if (detail.isError) {
    const notFound =
      detail.error instanceof ApiError && detail.error.status === 404;
    return (
      <PageFrame crumb="Email">
        {notFound ? (
          <Alert tone="warning" title="This email is no longer in the queue">
            It was already retried or discarded, or it was cleaned away after 7
            days.
            <Link
              href={EMAIL_ROUTES.failures}
              className={buttonStyles({ variant: "secondary" }) + " mt-3"}
            >
              Back to email failures
            </Link>
          </Alert>
        ) : (
          <Alert tone="error" title="We couldn't load this email">
            {detail.error.message}
            <Button
              variant="secondary"
              onClick={() => void detail.refetch()}
              className="mt-3"
            >
              Try again
            </Button>
          </Alert>
        )}
      </PageFrame>
    );
  }

  return <FailureView failure={detail.data} onDone={setOutcome} />;
}

/** The breadcrumb and the page title, shared by the loading, error and loaded views. */
function PageFrame({
  crumb,
  children,
}: {
  crumb: string;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="space-y-2.5">
        <Breadcrumb items={[FAILURES_CRUMB, { label: crumb }]} />
        <div>
          <h1 className="text-2xl font-semibold">Failed email</h1>
          <p className="text-muted">Why it was not delivered, and what to do</p>
        </div>
      </div>
      {children}
    </div>
  );
}

function FailureView({
  failure,
  onDone,
}: {
  failure: EmailDeadLetterDetailDto;
  onDone: (outcome: Exclude<Outcome, null>) => void;
}) {
  const router = useRouter();
  const [discardOpen, setDiscardOpen] = useState(false);
  const retry = useRetryEmailDeadLetter();
  const discard = useDiscardEmailDeadLetter();

  // Leaving the page hides it (React <Activity>) instead of unmounting it, so an open dialog
  // would still be open when the admin comes back. Close it as the page is hidden.
  useLayoutEffect(() => () => setDiscardOpen(false), []);

  const expired = isLinkExpired(failure.linkExpiresAt);
  const label = emailTypeLabel(failure.type);

  const closeDialog = () => {
    discard.reset();
    setDiscardOpen(false);
  };

  return (
    <PageFrame crumb={label}>
      {expired && (
        <Alert tone="warning" title="The link in this email has expired">
          Sending it again would deliver a link that no longer works. Send a new
          invite from the{" "}
          <Link href={USER_ROUTES.list} className="font-semibold underline">
            Users page
          </Link>{" "}
          instead, then discard this email.
        </Alert>
      )}
      {retry.isError && (
        <Alert tone="error" title="We couldn't retry this email">
          {retry.error.message}
        </Alert>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <Card title={label} description={`To ${failure.recipient}`}>
          <DescriptionList
            items={[
              { label: "Email", value: label },
              { label: "Recipient", value: failure.recipient },
              { label: "First name", value: failure.firstName ?? "Unknown" },
              { label: "Reason", value: failure.reason },
              {
                label: "Attempts",
                value: `${failure.attempts} (3 automatic${
                  failure.attempts > 3 ? ", then by hand" : ""
                })`,
              },
              {
                label: "Created",
                value: `${formatDate(failure.createdAt, "long")} UTC`,
              },
              {
                label: "Last failed",
                value: `${formatDate(failure.failedAt, "long")} UTC`,
              },
              {
                label: "Link works until",
                value: failure.linkExpiresAt ? (
                  <span className="inline-flex flex-wrap items-center gap-2">
                    {`${formatDate(failure.linkExpiresAt, "long")} UTC`}
                    {expired && <Badge tone="danger">Expired</Badge>}
                  </span>
                ) : (
                  "No deadline"
                ),
              },
            ]}
          />
        </Card>

        <Card
          title="What to do"
          description="Fix the cause first (for example the sender domain), then retry. A retry makes one more attempt."
        >
          <div className="flex flex-col gap-3">
            <Button
              onClick={() => {
                retry.reset();
                retry.mutate(failure.id, {
                  onSuccess: () => onDone("retried"),
                });
              }}
              isPending={retry.isPending}
            >
              {!retry.isPending && (
                <RotateCw aria-hidden="true" className="size-4" />
              )}
              {retry.isPending ? "Retrying…" : "Retry sending"}
            </Button>
            <Button variant="danger" onClick={() => setDiscardOpen(true)}>
              Discard email
            </Button>
          </div>
        </Card>
      </div>

      <DiscardEmailFailureDialog
        open={discardOpen}
        isPending={discard.isPending}
        error={discard.error?.message}
        onClose={closeDialog}
        onConfirm={() =>
          discard.mutate(failure.id, {
            onSuccess: () => {
              onDone("discarded");
              setDiscardOpen(false);
              router.push(EMAIL_ROUTES.failures);
            },
          })
        }
      />
    </PageFrame>
  );
}
