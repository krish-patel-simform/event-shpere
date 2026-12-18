import Link from "next/link";
import {
  Alert,
  Badge,
  Button,
  buttonStyles,
  ListSkeleton,
} from "@/src/core/ui";
import { formatDate } from "@/src/core/format/format-date";
import { adminOrganizerHref } from "@/src/features/organizer";
import type { PendingOrganizerDto } from "../../schemas/admin-dashboard.schemas";
import { EmptyState } from "../EmptyState";

type OrganizerApprovalQueueProps = {
  organizers: readonly PendingOrganizerDto[];
  /** All waiting organizers, of which `organizers` is the first few. */
  total: number;
  viewAllHref: string;
  /** The first load is running: a skeleton shows instead of the rows. */
  isLoading?: boolean;
  /** The load failed: the message, with a retry. */
  error?: string | null;
  onRetry?: () => void;
};

/**
 * Organizers waiting for an admin decision (the longest waiting first). A row only leads to the
 * organizer's review page, where the decision is made (approve needs a verified email, reject
 * needs a reason): the dashboard does not decide anything itself.
 */
export function OrganizerApprovalQueue({
  organizers,
  total,
  viewAllHref,
  isLoading = false,
  error = null,
  onRetry,
}: OrganizerApprovalQueueProps) {
  return (
    <section
      aria-labelledby="approval-queue-title"
      className="overflow-hidden rounded-lg border border-line bg-surface"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <h2 id="approval-queue-title" className="font-semibold">
            Organizer approval queue
          </h2>
          <p className="text-sm text-muted">
            Applicants can&apos;t create events until approved
          </p>
        </div>
        {!isLoading && !error && total > 0 && (
          <Link href={viewAllHref} className="text-sm font-semibold text-link">
            View all {total}
          </Link>
        )}
      </div>

      {isLoading ? (
        <ListSkeleton
          label="Loading organizer approvals"
          rows={3}
          cells={["h-5 w-1/4", "h-5 w-1/4", "h-5 w-1/5", "h-5 w-1/6"]}
        />
      ) : error ? (
        <div className="p-5">
          <Alert tone="error" title="We couldn't load the approval queue">
            {error}
            {onRetry && (
              <Button variant="secondary" onClick={onRetry} className="mt-3">
                Try again
              </Button>
            )}
          </Alert>
        </div>
      ) : organizers.length === 0 ? (
        <EmptyState>No organizers waiting for approval.</EmptyState>
      ) : (
        // Wide table: it scrolls inside the card on phones, not the whole page.
        <div className="relative overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-subtle text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-semibold">
                  Organisation
                </th>
                <th scope="col" className="px-4 py-2.5 font-semibold">
                  Applicant
                </th>
                <th scope="col" className="px-4 py-2.5 font-semibold">
                  Email
                </th>
                <th scope="col" className="px-4 py-2.5 font-semibold">
                  Applied
                </th>
                <th
                  scope="col"
                  className="px-4 py-2.5 text-right font-semibold"
                >
                  Review
                </th>
              </tr>
            </thead>
            <tbody>
              {organizers.map((organizer) => (
                <OrganizerRow key={organizer.id} organizer={organizer} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function OrganizerRow({ organizer }: { organizer: PendingOrganizerDto }) {
  const name = `${organizer.organizerFirstName} ${organizer.organizerLastName}`;

  return (
    <tr className="border-t border-line align-middle">
      <td className="px-4 py-3.5">
        <p className="font-semibold">{organizer.organizationName}</p>
        {organizer.organizationWebsite ? (
          <a
            href={organizer.organizationWebsite}
            target="_blank"
            rel="noopener noreferrer"
            className="text-link"
          >
            {organizer.organizationWebsite.replace(/^https?:\/\//, "")}
          </a>
        ) : (
          <p className="text-muted">No website</p>
        )}
      </td>
      <td className="px-4 py-3.5">
        <p className="font-semibold">{name}</p>
        <p className="text-muted">{organizer.email}</p>
      </td>
      <td className="px-4 py-3.5">
        {organizer.emailVerified ? (
          <Badge tone="success">Verified</Badge>
        ) : (
          <Badge tone="warning">Not verified</Badge>
        )}
      </td>
      <td className="whitespace-nowrap px-4 py-3.5">
        {formatDate(organizer.appliedAt)}
      </td>
      <td className="px-4 py-3.5 text-right">
        <Link
          href={adminOrganizerHref(organizer.id)}
          aria-label={`View ${organizer.organizationName}`}
          className={buttonStyles({ variant: "secondary" })}
        >
          View
        </Link>
      </td>
    </tr>
  );
}
