import Link from "next/link";
import { formatCount } from "@/src/core/format/format-number";
import { Card, cn, SourceBadge, type DataSource } from "@/src/core/ui";
import { formatMoney } from "@/src/features/payments";
import { ORGANIZER_ROUTES } from "@/src/features/organizer";
import type { OrganizerRevenue } from "../types/revenue";
import { formatSigned } from "../utils/revenue-view";

const TH = "px-4 py-2.5 font-semibold";

/**
 * The organizers that bring in the most fees: payments, volume, refunds, the fees the platform
 * keeps and what is left of them after Stripe's cost. Organizers always receive the full price they
 * set, so none of this is theirs.
 */
export function TopOrganizersTable({
  organizers,
  rangeLabel,
  source = "static",
}: {
  organizers: readonly OrganizerRevenue[];
  rangeLabel: string;
  /** `live` once the organizers come from our records, `static` while they are sample data. */
  source?: DataSource;
}) {
  // The net per organizer is Stripe's to say and its ledger names no organizer, so a live list has
  // none: the column is left out rather than a column of dashes.
  const showNet = organizers.some((org) => org.netCents !== null);
  return (
    <Card
      title="Top organizers"
      description={`${rangeLabel} · by fees collected`}
      action={
        <div className="flex items-center gap-3">
          <SourceBadge source={source} />
          <Link
            href={ORGANIZER_ROUTES.list}
            className="text-sm font-semibold text-link hover:underline"
          >
            All organizers
          </Link>
        </div>
      }
      flush
    >
      {organizers.length === 0 ? (
        <p className="px-5 py-10 text-center text-muted">
          No organizer has had a payment in this range.
        </p>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-subtle text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th scope="col" className={TH}>
                  Organizer
                </th>
                <th scope="col" className={cn(TH, "text-right")}>
                  Payments
                </th>
                <th scope="col" className={cn(TH, "text-right")}>
                  Volume
                </th>
                <th scope="col" className={cn(TH, "text-right")}>
                  Refunds
                </th>
                <th scope="col" className={cn(TH, "text-right")}>
                  Fees
                </th>
                {showNet && (
                  <th scope="col" className={cn(TH, "text-right")}>
                    Net to platform
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {organizers.map((org) => (
                <tr key={org.id} className="border-t border-line">
                  <td className="px-4 py-3">
                    <div className="font-semibold">{org.name}</div>
                    <div className="text-muted">{org.owner}</div>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {formatCount(org.payments)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {formatMoney(org.volumeCents)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-muted">
                    {org.refunds > 0 ? org.refunds : "—"}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {formatMoney(org.feesCents)}
                  </td>
                  {showNet && (
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                      {org.netCents === null ? "—" : formatSigned(org.netCents)}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
