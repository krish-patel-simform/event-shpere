import { Check, Landmark, X } from "lucide-react";
import Link from "next/link";
import { Avatar, Badge, cn } from "@/src/core/ui";
import { adminOrganizerHref } from "@/src/features/organizer";
import type { AdminPayoutAccountDto } from "../schemas/stripe-payout-account.schema";
import {
  ADMIN_STATE_LABEL,
  ADMIN_STATE_TONE,
  adminPayoutStateOf,
  reasonAndEffect,
} from "../utils/admin-payout-status";

const TH = "px-4 py-2.5 font-semibold";

/** Yes / No with an icon, so the answer is not told by colour alone. */
function YesNo({ value }: { value: boolean }) {
  return value ? (
    <span className="inline-flex items-center gap-1.5 text-success">
      <Check aria-hidden="true" className="size-4" /> Yes
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 text-muted">
      <X aria-hidden="true" className="size-4" /> No
    </span>
  );
}

/**
 * The organizers' Stripe accounts of one page: who they are, the masked account id, the state
 * Stripe's flags give, and why a blocked organizer is blocked. Read only: the organizer fixes an
 * account on Stripe, the admin cannot change it here.
 */
export function PayoutAccountsTable({
  accounts,
}: {
  accounts: readonly AdminPayoutAccountDto[];
}) {
  if (accounts.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 px-5 py-10 text-center">
        <Landmark aria-hidden="true" className="size-8 text-brand" />
        <p className="text-base font-semibold">No accounts in this status</p>
        <p className="max-w-sm text-muted">
          Choose another tab to see the other organizers.
        </p>
      </div>
    );
  }

  return (
    // Wide table: it scrolls inside the card on phones, not the whole page.
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-surface-subtle text-left text-xs uppercase tracking-wide text-muted">
          <tr>
            <th scope="col" className={TH}>
              Organizer
            </th>
            <th scope="col" className={TH}>
              Stripe account
            </th>
            <th scope="col" className={TH}>
              Status
            </th>
            <th scope="col" className={TH}>
              Details
            </th>
            <th scope="col" className={TH}>
              Transfers
            </th>
            <th scope="col" className={TH}>
              Payouts
            </th>
            <th scope="col" className={TH}>
              Reason and effect
            </th>
            <th scope="col" className={cn(TH, "text-right")}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {accounts.map((account) => {
            const status = adminPayoutStateOf(account);
            const { reason, effect } = reasonAndEffect(account, status);
            return (
              <tr key={account.organizerId} className="border-t border-line">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <Avatar name={account.organizationName} />
                    <div className="min-w-0">
                      <div className="font-semibold">
                        {account.organizationName}
                      </div>
                      <div className="text-muted">
                        {account.ownerName} · {account.email}
                      </div>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3">
                  {account.stripeAccountId ? (
                    <code className="rounded border border-line bg-surface-subtle px-1.5 py-0.5 text-xs">
                      {account.stripeAccountId}
                    </code>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <Badge tone={ADMIN_STATE_TONE(status)}>
                    {ADMIN_STATE_LABEL[status]}
                  </Badge>
                </td>
                <td className="px-4 py-3">
                  <YesNo value={account.detailsSubmitted} />
                </td>
                <td className="px-4 py-3">
                  <YesNo value={account.transfersEnabled} />
                </td>
                <td className="px-4 py-3">
                  <YesNo value={account.payoutsEnabled} />
                </td>
                <td className="max-w-xs px-4 py-3">
                  <div>{reason}</div>
                  <div className="text-muted">{effect}</div>
                </td>
                <td className="px-4 py-3 text-right">
                  <Link
                    href={adminOrganizerHref(account.organizerId)}
                    className="font-semibold text-link hover:underline"
                  >
                    View organizer
                    <span className="sr-only"> {account.organizationName}</span>
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
