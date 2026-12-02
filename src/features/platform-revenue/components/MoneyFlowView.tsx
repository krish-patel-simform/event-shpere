import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import { Badge, Breadcrumb, Card, cn } from "@/src/core/ui";
import { formatMoney } from "@/src/features/payments";
import { REVENUE_ROUTES } from "../routes";
import { formatExact as exact } from "../utils/revenue-view";

// The example of one payment: a $1,500 ticket, the $50 platform fee, and Stripe's cost at the same
// rate as the sample data (2.36% of what was charged). The amounts and the rate are examples.
const TICKET = 150_000;
const FEE = 5_000;
const CHARGED = TICKET + FEE;
const STRIPE_COST = Math.round(CHARGED * 0.0236);
const KEPT = FEE - STRIPE_COST;

function Step({
  step,
  amount,
  text,
  tone = "plain",
}: {
  step: string;
  amount: string;
  text: string;
  tone?: "plain" | "organizer" | "platform";
}) {
  return (
    <div
      className={cn(
        "min-w-0 flex-1 rounded-lg border p-4",
        tone === "organizer" && "border-success/40 bg-success-soft",
        tone === "platform" && "border-info/30 bg-info-soft",
        tone === "plain" && "border-line bg-surface",
      )}
    >
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">
        {step}
      </p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{amount}</p>
      <p className="mt-1 text-sm text-muted">{text}</p>
    </div>
  );
}

const Arrow = () => (
  <span
    aria-hidden="true"
    className="flex items-center justify-center text-muted"
  >
    <ArrowRight className="size-6 max-lg:rotate-90" />
  </span>
);

function Source({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">{children}</span>
  );
}

/**
 * "How the money moves": one payment followed step by step, what happens on a refund, and where
 * each number on the revenue pages comes from (our database or Stripe). It is for admins to read
 * before trusting the figures.
 */
export function MoneyFlowView() {
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <Breadcrumb
        items={[
          { label: "Platform revenue", href: REVENUE_ROUTES.overview },
          { label: "How the money moves" },
        ]}
      />
      <div>
        <h1 className="text-2xl font-semibold">How the money moves</h1>
        <p className="max-w-3xl text-muted">
          An example with a {formatMoney(TICKET)} ticket and the{" "}
          {formatMoney(FEE)} platform fee. Used by admins to understand the
          revenue pages. Amounts and the Stripe rate are examples.
        </p>
      </div>

      <Card title="One payment, step by step">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-stretch">
          <Step
            step="1 · Attendee pays"
            amount={formatMoney(CHARGED)}
            text={`One card payment for a ${formatMoney(TICKET)} ticket and the ${formatMoney(FEE)} fee`}
          />
          <Arrow />
          <Step
            step="2 · Stripe takes the payment"
            amount={formatMoney(CHARGED)}
            text="One destination charge on the EventSphere Stripe account"
          />
          <Arrow />
          <div className="flex min-w-0 flex-[1.3] flex-col gap-3">
            <Step
              step="3a · To the organizer"
              amount={formatMoney(TICKET)}
              text="Sent straight to their connected Stripe account, then to their bank on their schedule"
              tone="organizer"
            />
            <Step
              step="3b · Kept by EventSphere"
              amount={formatMoney(FEE)}
              text={`Application fee. Stripe's cost of ${exact(STRIPE_COST)} comes out of it, so the platform keeps ${exact(KEPT)}.`}
              tone="platform"
            />
          </div>
        </div>
      </Card>

      <Card title="When a payment is refunded">
        <div className="grid gap-5 md:grid-cols-3">
          <div>
            <p className="font-semibold">Full refund</p>
            <p className="mt-1 text-muted">
              The attendee gets {formatMoney(CHARGED)} back. The
              organizer&apos;s {formatMoney(TICKET)} is taken back from their
              account and the {formatMoney(FEE)} fee is returned. Stripe&apos;s
              processing cost is not returned, so the platform loses{" "}
              {exact(STRIPE_COST)}.
            </p>
          </div>
          <div>
            <p className="font-semibold">Partial refund</p>
            <p className="mt-1 text-muted">
              Only the amount refunded moves. The fee is kept unless the whole
              payment is refunded.
            </p>
          </div>
          <div>
            <p className="font-semibold">Organizer balance too low</p>
            <p className="mt-1 text-muted">
              The refund still goes out and the organizer&apos;s balance goes
              below zero. It is made up from their next sales.
            </p>
          </div>
        </div>
      </Card>

      <Card
        title="Where each number on the revenue pages comes from"
        description="Stripe is the source of truth for money. Our database keeps the link to events and people."
        flush
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-subtle text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-semibold">
                  Number
                </th>
                <th scope="col" className="px-4 py-2.5 font-semibold">
                  Source
                </th>
                <th scope="col" className="px-4 py-2.5 font-semibold">
                  Notes
                </th>
              </tr>
            </thead>
            <tbody>
              {[
                {
                  number: "Fees collected, fees returned",
                  source: (
                    <Source>
                      <Badge tone="brand">Our database</Badge> checked against
                      Stripe
                    </Source>
                  ),
                  notes:
                    "Taken from the fee saved on each payment when it was created.",
                },
                {
                  number: "Stripe processing cost",
                  source: <Badge tone="success">Stripe</Badge>,
                  notes:
                    "The fee on each charge in Stripe's balance records. Not known until Stripe confirms the payment.",
                },
                {
                  number: "Platform balance, in transit",
                  source: <Badge tone="success">Stripe</Badge>,
                  notes:
                    "Live from the balance and payouts of the EventSphere Stripe account.",
                },
                {
                  number: "Top organizers, per-day chart",
                  source: <Badge tone="brand">Our database</Badge>,
                  notes: "Counts payments by organizer and day.",
                },
                {
                  number: "Matches Stripe",
                  source: <Badge tone="warning">Nightly job</Badge>,
                  notes:
                    "Compares our totals with Stripe for the same period and flags any gap.",
                },
              ].map((row) => (
                <tr key={row.number} className="border-t border-line align-top">
                  <td className="px-4 py-3 font-semibold">{row.number}</td>
                  <td className="px-4 py-3">{row.source}</td>
                  <td className="px-4 py-3 text-muted">{row.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
