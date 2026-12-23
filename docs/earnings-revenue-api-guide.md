# Earnings and Platform revenue: Stripe topics, snippets and build plan

Written 2026-12-02. The UI exists (features `earnings` and `platform-revenue`, sample data, marked
"Static"). The API does not. This file is the hand-off for the session that builds it. The short topic
list is Part F of [stripe-integration-topics.md](stripe-integration-topics.md); this file adds the code
and the plan. Official-doc links were fetched on 2026-12-01.

## 0. How to start the next session

Read, in this order: this file, then `docs/stripe-integration-topics.md` Part F and
`docs/payment-refund-flow.md`, then `src/features/earnings/types/earnings.ts` and
`src/features/platform-revenue/types/revenue.ts` (the shapes the API must return). Then say:

> Build Phase 3 of `docs/earnings-revenue-api-guide.md`, starting at Step 0 (the test-mode spike).
> Build mode. Do not stop to ask inside a step.

Rules that still apply: one feature per domain (do not edit `payments` files except agreed exports), Drizzle
only, show code with Edit/Write, USD is a label only, India time for day boundaries, no co-author line in
commits, no `placeholderData`, default React Query freshness plus a Refresh button.

## 1. The picture in five lines

1. **Balance** = how much money an account has now (`available`, `pending`).
2. **Balance transaction** = one line of that account's ledger (charge, fee, transfer, refund, payout). The balance is the sum of its lines.
3. **Payout** = money moved from a Stripe balance to a bank account. It is itself a ledger line and carries every line that became available since the last payout.
4. There are **two ledgers**: the platform's (EventSphere) and one per organizer (connected account). A call hits the platform; add `Stripe-Account: acct_...` (SDK: `{ stripeAccount }`) to hit an organizer.
5. A ticket is a **destination charge**: the buyer pays the total, Stripe moves `total - fee` to the organizer's pending balance, the platform keeps the fee and pays Stripe's processing cost.

```
Buyer pays  $10.00  (ticket $9.00 + our fee $1.00)     <- payments.total_amount
   |
   v  PLATFORM ledger  (measured 2026-12-02)             ORGANIZER ledger (acct_...)
 charge          +$10.00  (Stripe fee on it: $0.59)      payment  amount $10.00, fee $1.00, NET $9.00
 transfer        -$10.00  (the FULL amount) ----------->   (the "fee" on this line is OUR fee; the
 application_fee  +$1.00  (our fee comes back)              organizer's price is the NET, not the amount)
 we keep          $1.00 - $0.59 Stripe cost = $0.41       payout: -$9.00 -> their bank
```

The first version of this diagram showed the transfer as ticket-only (`-$400`). The measured ledger (Step 0
results below) shows the transfer is the whole charge and the fee returns as its own `application_fee` line.

A refund of ours uses `reverse_transfer: true` (takes the price back from the organizer) and
`refund_application_fee` (gives our fee back only when the organizer cancels). See
`docs/payment-refund-flow.md`.

## 2. Where every number on every screen comes from

Rule: **what is OURS to know comes from our tables; what is STRIPE's to say comes from Stripe.**

| Screen / number                                             | Source                                                            | Stripe call?                                     |
| ----------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------ |
| Organizer: sales, refunded, per day, per event              | `payments` + `refunds` (price only, never the fee; `splitRefund`) | none                                             |
| Organizer: available / pending / in transit                 | Balance of the connected account                                  | `balance.retrieve` + `payouts.list` (in transit) |
| Organizer: payouts list, payout detail header, status       | Payouts of the connected account                                  | `payouts.list` / `payouts.retrieve`              |
| Organizer: lines inside a payout                            | `balance_transactions.list({ payout })` mapped to our rows        | yes (or our mirror, Step 6)                      |
| Organizer: Transactions tab, pending / available / paid out | our payments + refunds with the settlement facts from Stripe      | via Steps 5 and 6                                |
| Organizer: "Weekly on Fridays"                              | Balance Settings of the account                                   | `balanceSettings.retrieve`                       |
| Admin: fees collected / returned, volume, top organizers    | `payments.platform_fee_amount`, `refunds` (`splitRefund`)         | none                                             |
| Admin: Stripe cost                                          | `fee` on each charge's balance transaction                        | one read per payment, stored once                |
| Admin: platform balance, in transit, payouts to our bank    | Balance and Payouts of the PLATFORM account                       | yes                                              |
| Admin: "Matches Stripe"                                     | nightly job: our totals vs Stripe's                               | yes (job only)                                   |

## 3. Topics, official docs, and how we would use each

Every snippet is a sketch against the installed `stripe@23.2.0`. The real files follow
`src/features/payment-history/server/stripe-receipt.gateway.ts`: the feature's own `new Stripe(env.STRIPE_SECRET_KEY)`,
small views out, never Stripe objects. The service wraps a Stripe failure (log without data, generic 503) like
`withStripe` in `payout-account.service.ts`.

### T1. Balance

Docs: https://docs.stripe.com/api/balance/balance_object , https://docs.stripe.com/api/balance/balance_retrieve , https://docs.stripe.com/connect/account-balances

`available` and `pending` are arrays, one entry per currency (we read `usd` only). A negative balance blocks
payouts and is carried by the platform (`losses_collector: application`).

```ts
// src/features/earnings/server/stripe-earnings.gateway.ts
import "server-only";
import Stripe from "stripe";
import { env } from "../../../config/env";

const stripe = new Stripe(env.STRIPE_SECRET_KEY);

/** null = the PLATFORM's own balance; an acct_... = that organizer's. */
const asAccount = (accountId: string | null) =>
  accountId ? { stripeAccount: accountId } : undefined;

const usd = (lines: { currency: string; amount: number }[]) =>
  lines.find((line) => line.currency === "usd")?.amount ?? 0;

export type BalanceView = { availableCents: number; pendingCents: number };

export async function retrieveBalance(
  accountId: string | null,
): Promise<BalanceView> {
  const balance = await stripe.balance.retrieve({}, asAccount(accountId));
  return {
    availableCents: usd(balance.available),
    pendingCents: usd(balance.pending),
  };
}
```

### T2. Balance transactions (the ledger)

Docs: https://docs.stripe.com/api/balance_transactions/object , https://docs.stripe.com/api/balance_transactions/list , https://docs.stripe.com/reports/balance-transaction-types

Fields: `amount`, `fee`, `net`, `type`, `status` (`available` or `pending`), `available_on` (unix seconds),
`created`, `source`. List filters: `payout`, `source`, `type`, `created`, `currency`; page size 1 to 100, cursor
paging (`starting_after`). **There is no total count, no free-text search and no numbered pages.**

```ts
export type LedgerLineView = {
  id: string;
  type: string;
  sourceId: string | null;
  amountCents: number;
  feeCents: number;
  netCents: number;
  state: "pending" | "available";
  availableOn: string;
  createdAt: string;
};

const iso = (seconds: number) => new Date(seconds * 1000).toISOString();
const seconds = (date: Date) => Math.floor(date.getTime() / 1000);

export async function listLedger(
  accountId: string | null,
  filter: {
    payoutId?: string;
    from?: Date;
    to?: Date;
    after?: string;
    limit: number;
  },
): Promise<{ lines: LedgerLineView[]; hasMore: boolean }> {
  const page = await stripe.balanceTransactions.list(
    {
      limit: filter.limit,
      currency: "usd",
      ...(filter.payoutId ? { payout: filter.payoutId } : {}),
      ...(filter.after ? { starting_after: filter.after } : {}),
      ...(filter.from || filter.to
        ? {
            created: {
              ...(filter.from ? { gte: seconds(filter.from) } : {}),
              ...(filter.to ? { lt: seconds(filter.to) } : {}),
            },
          }
        : {}),
    },
    asAccount(accountId),
  );
  return {
    hasMore: page.has_more,
    lines: page.data.map((line) => ({
      id: line.id,
      type: line.type,
      sourceId:
        typeof line.source === "string"
          ? line.source
          : (line.source?.id ?? null),
      amountCents: line.amount,
      feeCents: line.fee,
      netCents: line.net,
      state: line.status === "pending" ? "pending" : "available",
      availableOn: iso(line.available_on),
      createdAt: iso(line.created),
    })),
  };
}
```

Because Stripe cannot count, search or number pages, the Transactions tab (numbered pagination, search by buyer,
totals) cannot be a straight pass-through: see decision D1 and Steps 5 and 6.

### T3. Payouts

Docs: https://docs.stripe.com/api/payouts/object , https://docs.stripe.com/api/payouts/list , https://docs.stripe.com/payouts , https://docs.stripe.com/connect/payouts-connected-accounts

`status` is `pending`, `in_transit`, `paid`, `failed` or `canceled`. Also `arrival_date`, `automatic`, `failure_code`
and `failure_message` (failed only), `destination` (the bank), `balance_transaction`, `reconciliation_status`.
The list filter documents `pending`, `paid`, `failed`, `canceled`: **`in_transit` is not a filter value**, so list
and pick `in_transit` out yourself.

```ts
export type PayoutView = {
  id: string;
  status: "pending" | "in_transit" | "paid" | "failed" | "canceled";
  amountCents: number;
  createdAt: string;
  arrivesAt: string | null;
  automatic: boolean;
  failureCode: string | null;
  failureMessage: string | null;
};

const PAYOUT_STATUSES = [
  "pending",
  "in_transit",
  "paid",
  "failed",
  "canceled",
] as const;

export async function listPayouts(
  accountId: string | null,
  opts: { after?: string; limit: number },
): Promise<{ payouts: PayoutView[]; hasMore: boolean }> {
  const page = await stripe.payouts.list(
    {
      limit: opts.limit,
      ...(opts.after ? { starting_after: opts.after } : {}),
    },
    asAccount(accountId),
  );
  return {
    hasMore: page.has_more,
    payouts: page.data.flatMap((payout): PayoutView[] => {
      const status = PAYOUT_STATUSES.find((s) => s === payout.status);
      if (!status) return []; // a status we do not know: skip it, log without data
      return [
        {
          id: payout.id,
          status,
          amountCents: payout.amount,
          createdAt: iso(payout.created),
          arrivesAt:
            status === "failed" || status === "canceled"
              ? null
              : iso(payout.arrival_date),
          automatic: payout.automatic,
          failureCode: payout.failure_code,
          failureMessage: payout.failure_message,
        },
      ];
    }),
  };
}
```

### T4. The payments inside one payout (payout detail)

Docs: https://docs.stripe.com/payouts/reconciliation , https://docs.stripe.com/reports/payout-reconciliation

`balance_transactions.list({ payout: "po_..." }, { stripeAccount })`. The docs say this works **only for automatic
payouts**. A restricted key needs `balance_read`. Each line's `source` is an object on the CONNECTED account (a
destination payment `py_...` or a payment refund `pyr_...`), not our `pi_...`, so mapping to our rows needs the
chain in T6.

```ts
// Auto-paging: a payout can carry more than 100 lines.
export async function* payoutLines(accountId: string, payoutId: string) {
  for await (const line of stripe.balanceTransactions.list(
    { payout: payoutId, limit: 100 },
    { stripeAccount: accountId },
  )) {
    yield line;
  }
}
```

### T5. Calling as a connected account

Docs: https://docs.stripe.com/connect/authentication

The `Stripe-Account` header is `{ stripeAccount: "acct_..." }` in the SDK. **The account id is NEVER read from the
URL or the body.** It comes from the signed-in organizer's `organizer_payout_accounts` rows (all of them: a closed
account still owns old payouts). A payout id from the URL is accepted only if Stripe returns it for that organizer's
account: `stripe.payouts.retrieve(id, {}, { stripeAccount })` says "no such payout" for someone else's, and we map
that to 404.

### T6. Linking Stripe's lines back to OUR payments (the hard part)

Docs: https://docs.stripe.com/connect/destination-charges , https://docs.stripe.com/api/transfers/object , https://docs.stripe.com/api/application_fees/object , https://docs.stripe.com/api/charges/object

Our `payments.stripe_payment_intent_id` (`pi_`) is a PLATFORM id. The organizer's ledger shows the destination
payment. Documented chain: `PaymentIntent.latest_charge` (`ch_`), then `Charge.transfer` (`tr_`), then
`Transfer.destination_payment` (`py_`). A refund with `reverse_transfer` creates a transfer reversal whose
`destination_payment_refund` is the `pyr_` the organizer sees.

```ts
// Called once, when the payment succeeds (payment webhook), and stored on our side.
export async function retrieveSettlementIds(paymentIntentId: string) {
  const intent = await stripe.paymentIntents.retrieve(paymentIntentId, {
    expand: ["latest_charge.balance_transaction", "latest_charge.transfer"],
  });
  const charge =
    typeof intent.latest_charge === "object" ? intent.latest_charge : null;
  const transfer =
    charge && typeof charge.transfer === "object" ? charge.transfer : null;
  const txn =
    charge && typeof charge.balance_transaction === "object"
      ? charge.balance_transaction
      : null;
  return {
    chargeId: charge?.id ?? null,
    transferId: transfer?.id ?? null,
    // py_..., what the organizer's ledger lines point at
    destinationPaymentId:
      typeof transfer?.destination_payment === "string"
        ? transfer.destination_payment
        : null,
    stripeFeeCents: txn?.fee ?? null, // the admin's "Stripe cost"
    platformAvailableOn: txn ? iso(txn.available_on) : null,
  };
}
```

This is the main risk of the phase. Step 0 must prove the chain end to end in test mode before anything else is built.

### T7. Stripe's cost per payment (admin)

Docs: https://docs.stripe.com/api/charges/object (`balance_transaction`) , https://docs.stripe.com/api/balance_transactions/object (`fee`, `fee_details`)

The `fee` of the charge's balance transaction, read in T6, stored once, never recomputed. It is not known until Stripe
confirms the payment, and a refund does not return Stripe's fee.

### T8. Payout schedule

Docs: https://docs.stripe.com/connect/manage-payout-schedule . SDK: `stripe.balanceSettings`.

For Accounts v2 the schedule lives in Balance Settings, `payments.payouts.schedule.interval`.

```ts
const settings = await stripe.balanceSettings.retrieve(
  {},
  { stripeAccount: accountId },
);
const interval = settings.payments?.payouts?.schedule?.interval;
// "manual" | "daily" | "weekly" | "monthly"
```

Whether a recipient-only v2 account allows this call is NOT stated by the docs (Step 0, question 2).

### T9. Webhooks

Docs: https://docs.stripe.com/api/events/types , https://docs.stripe.com/connect/webhooks

Events: `payout.created`, `payout.updated`, `payout.paid`, `payout.failed`, `payout.canceled`,
`payout.reconciliation_completed` (the lines can now be queried) and `balance.available`. A destination on the scope
**Connected accounts** delivers the organizers' events (the event carries `event.account = acct_...`); **Your
account** delivers the platform's. For Accounts v2, payouts send only these v1 events. It is a second snapshot
endpoint with its own `whsec_`.

```ts
// app/api/webhooks/stripe-payout/route.ts (same shape as stripe-payment/route.ts)
export const POST = route(
  { auth: "public", rateLimit: "none" },
  async ({ req }) => {
    const signature = req.headers.get("stripe-signature");
    if (!signature) throw new ValidationError("Missing webhook signature");
    await payoutWebhookService.handle(await req.text(), signature); // RAW body
    return ok({ received: true });
  },
);

// In the service: verify, dedupe on evt_ in stripe_webhook_events (same transaction as the change), then
const event = stripe.webhooks.constructEvent(
  rawBody,
  signature,
  env.STRIPE_PAYOUT_WEBHOOK_SECRET,
);
switch (event.type) {
  case "payout.created":
  case "payout.updated":
  case "payout.paid":
  case "payout.failed":
  case "payout.canceled": {
    const payout = event.data.object as Stripe.Payout;
    await repository.upsertPayout({
      accountId: event.account ?? null,
      payout: toView(payout),
    });
    break;
  }
  case "payout.reconciliation_completed":
    // list its lines and store them (Step 6)
    break;
}
```

The rules of the existing payment webhook still hold: answer 2xx fast, a failure becomes 5xx so Stripe retries, guard
transitions (never move `paid` back), and expect events out of order (`payout.paid` can arrive before
`payout.created`, so upsert).

### T10. Reconciliation and reports

Docs: https://docs.stripe.com/reports/payout-reconciliation , https://docs.stripe.com/reports/balance-transaction-types

Admin "Matches Stripe": a nightly cron (`app/api/cron/...`, guarded by `src/core/http/cron-auth.ts`, listed in
`vercel.json`) sums last night's payments and fees from OUR tables and from Stripe's list, stores one row (status, both
figures, `checked_at`), and the screen reads that row. Later, not in the first cut.

### T11. Testing

Docs: https://docs.stripe.com/connect/testing , https://docs.stripe.com/testing , https://docs.stripe.com/stripe-cli

Test bank accounts that make a payout fail, how to trigger a payout in test mode, `stripe trigger payout.paid`.
Warning from the page: an account created in LIVE mode with Accounts v2 exists only in live mode, and a sandbox key
cannot call it.

## 4. Decisions (recommendation first; confirm in the new session, they change files)

- **D1. Read live, or keep our own mirror?** Recommended: **both, in order.** Balance and the payouts list / payout
  header are read **live** (Steps 2 to 4: no new table, always right, one Stripe call each, React Query keeps it 60
  seconds, Refresh button). The **Transactions tabs and the payout lines are a mirror** (Steps 5 and 6), because Stripe
  cannot count, search by buyer or number pages, and its lines are not tied to our payment rows. The mirror is filled
  by webhooks, a backfill, and a re-list of the last days.
- **D2. Our ids in URLs.** The design shows `po_...`; the payments docs say a DTO never carries a Stripe id.
  Recommended: with the mirror, `stripe_payouts.id` (uuid) is the URL and Stripe's id stays on the server; the screen
  shows a short reference derived from it. Before the mirror exists (Steps 3 and 4) the live list has only Stripe ids:
  decide at Step 3 (an opaque signed reference, or the Stripe id behind the permission and ownership check). Ownership is
  enforced either way.
- **D3. Exports (CSV) and the nightly job.** After the screens work (Step 7).
- **D4. Currency.** USD only. Old INR rows are left out of money totals, not converted.

## 5. Build plan

One feature per domain, layering `route -> service -> repository -> db`, a gateway for Stripe. Permissions: organizer
`PAYMENT_VIEW_EVENT`, admin `PAYMENT_VIEW_ALL` (the pages already use them), rate limit `user-read`. DTOs are Zod schemas
next to the existing UI types. As each screen is wired, its `*.sample.ts` is replaced by a hook and its **Static** badge
and Preview picker go away.

**Step 0. Spike in test mode (no app code: a scratch script or the Stripe CLI). Do this first.**
Answer these and write the answers into this file:

1. Do `stripe.balance.retrieve({}, { stripeAccount })` and `stripe.payouts.list({}, { stripeAccount })` work for our recipient-only v2 account?
2. Can the platform read or set `balanceSettings` for that account (the payout schedule)?
3. Make a destination payment, then list the connected account's balance transactions: which `type`, and is `source` the `py_` from `charge.transfer.destination_payment` (the T6 chain)?
4. After a test payment, what do `available` and `pending` show, and when does `available_on` fall?
5. Trigger a payout and a failing payout (test bank): which `failure_code` values appear, and are the lines listable (`payout.reconciliation_completed`)?
6. Do the platform ledger lines match our table (`charge`, `transfer`, the fee on the charge, `application_fee`)?

Gate: if question 1 or 3 fails, stop and re-plan (D1 becomes "mirror everything from platform-side data").

### Step 0 results (run 2026-12-02, test mode, `stripe@23.2.0`, API version `2026-11-18.endive`)

Gate passed: questions 1 and 3 work. The spike left two harmless test objects in Stripe (a $10.00 destination
payment with a $4.00 refund, and a $1.00 manual payout) on the test connected account.

1. **Header on a recipient-only v2 account: yes.** `balance.retrieve`, `payouts.list`, `payouts.retrieve`,
   `payouts.create`, `balanceTransactions.list` and `charges.retrieve` all work with `{ stripeAccount }`. Note the
   SDK shape `retrieve(id, params, options)`: options go third, so `charges.retrieve(py, {}, { stripeAccount })`.
2. **Schedule: reading works** (`balanceSettings.retrieve`, platform and connected). It returned
   `payments.payouts.schedule.interval = "daily"` and `status = "enabled"`. So "Weekly on Fridays" in the sample is
   only a sample: the label must be built from the real `interval`. Setting the schedule was not tried.
3. **The T6 chain is proven.** `paymentIntent -> latest_charge -> transfer -> destination_payment (py_...)`. The
   organizer's ledger line has `type: "payment"` and `source: py_...`; `balanceTransactions.list({ source: py })`
   finds it. A refund with `reverse_transfer` gives a transfer reversal whose `destination_payment_refund` is the
   `pyr_...` of the organizer's `type: "payment_refund"` line.
4. **Availability.** The test card `pm_card_bypassPending` is available at once (`available_on` = now). Normal test
   payments were `pending` with `available_on` at 00:00 UTC two to five days later. `balance` follows the lines.
5. **Payouts.** A manual payout works (`status` `pending`, then `paid`), `type: "bank_account"`. Expanding
   `destination` gives `bank_name: "STRIPE TEST BANK"` and `last4: "0009"`, which is the `bankLabel`. A MANUAL payout
   cannot be listed by line: Stripe answers "Balance transaction history can only be filtered on automatic transfers,
   not manual". Not tested: a failing payout (needs a test bank number) and the `failure_code` list. Both wait for Step 3.
6. **Ledgers.** Platform: `charge +1000 (fee 59)`, `transfer -1000`, `application_fee +100`; the refund adds `refund
-400` and `transfer_refund +400`. Organizer: `payment amount 1000, fee 100, net 900`, then `payment_refund -400`.
   **The organizer's money is the line's `net`, not its `amount`** (the guide's T2 sketch maps `amount`: use `net`).

Other things found:

- A stale `acct_` in our table (not reachable with this key) answers `StripePermissionError`, code `account_invalid`.
  One bad account must never fail the whole page: treat it as "that account is not readable" and carry on.
- Straight after a payment is confirmed, `charge.balance_transaction` can still be `null`. The Stripe cost (T7) cannot
  be read at that instant: store it when present and back-fill it later (job or the next read).
- `payment_method_types` is rejected on this API version (our gateway already avoids it).

**Step 1. Organizer money from OUR database (no Stripe).** Feature `earnings/server`. A Drizzle repository for the
summary, the per-day and the per-event tables. Reuse `splitRefund`
(`src/features/payment-history/utils/refund-split.ts`; export it from that feature's index, or move it to `src/core`,
it is pure). Day boundaries are India time.

```ts
// per day; refunds are their own query; the organizer's own rows only
const days = await db
  .select({
    day: sql<string>`to_char(${paymentsTable.paidAt} at time zone 'Asia/Kolkata', 'YYYY-MM-DD')`.as(
      "day",
    ),
    count: sql<number>`count(*)::int`,
    salesCents: sql<number>`coalesce(sum(${paymentsTable.itemAmount}), 0)::int`,
  })
  .from(paymentsTable)
  .where(
    and(
      eq(paymentsTable.organizerId, organizerId), // from the session, never the request
      eq(paymentsTable.currency, "USD"),
      isNotNull(paymentsTable.paidAt), // succeeded, partially_refunded, refunded
      gte(paymentsTable.paidAt, from),
      lt(paymentsTable.paidAt, to),
    ),
  )
  .groupBy(sql`1`)
  .orderBy(sql`1`);
```

Refunds per day come from `refunds` (status `succeeded`, `refunded_at`) joined to `payments`; the organizer's share of a
refund is `splitRefund(...).priceRefunded`. The per-event table groups by event through the two registration tables
(see `payment-history.repository.ts` for the `unionAll` pattern and `parseDbTimestamp`). Tests: repository with mocks like
payment-history, plus one real-database check by the user. Wire `GET /api/organizer/earnings/overview?from&to` (summary,
days, events) and the hook `useGetEarningsOverview`.

**Step 2. Organizer balance (live).** `retrieveBalance(acct)` and `listPayouts(acct)` for "in transit" and the next-payout
date. The service resolves the account ids from `organizer_payout_accounts`; the state (`not_connected`, `active`,
`restricted`, `disconnected`) comes from the row flags, as in `payout-account.mapper.ts`. On failure the screen shows
"Stripe is not answering" with the last good time, never a fake zero. Added to the overview DTO.

**Step 3. Organizer payouts list and payout detail header (live).** `GET .../payouts` and `GET .../payouts/[payoutId]`,
ownership per T5. The status badges already exist (`PayoutStatusBadge`). The failed-payout banner reads
`failure_code` and `failure_message` through a table of our own words (an unknown code gets generic wording).

**Step 4. Admin revenue from OUR database.** Feature `platform-revenue/server`: fees collected (`sum(platform_fee_amount)`
of paid payments), fees returned (the fee part of `splitRefund`), volume, per-day bars (day / week / month grouping is
already in `revenue-view.ts`), top organizers, the fee-change breakdown from `platform_fee_settings`. Stripe cost needs T6
and T7: show "—" until Step 5 stores it. Platform balance and payouts: `retrieveBalance(null)` and `listPayouts(null)`.
Endpoints `GET /api/admin/revenue/overview|transactions|payouts`.

**Step 5. DROPPED 2026-12-02 (D5: no new table; see "Course correction" and Step 4b). Kept for history only.
Settlement facts on our side (migration).** A new schema file `src/db/schemas/settlements.schema.ts` (do not grow
`payments.schema.ts`):
`payment_settlements` (payment_id unique FK, `stripe_charge_id`, `stripe_transfer_id`, `destination_payment_id`,
`stripe_fee_cents`, `platform_available_on`), filled when the payment succeeds (through an agreed export of the `payments`
feature, or a job that back-fills succeeded payments that have no row); and `stripe_payouts` (uuid id, `stripe_account_id`
null = platform, `stripe_payout_id` unique, amount, status, arrival_date, `failure_code`, `failure_message`, `automatic`).
Then the Transactions tabs are SQL over our tables with numbered pages, search and filters, and "pending / available / paid
out" is derived: no payout line means pending until `available_on`, then available; attached to a payout means paid out.
The migration is committed with the code; the user runs `pnpm db:migrate`.

**Step 6. Payout lines and the payout webhook.** `app/api/webhooks/stripe-payout/route.ts` (T9), env
`STRIPE_PAYOUT_WEBHOOK_SECRET`, and `pnpm stripe:listen` extended for the Connect scope. On `payout.paid` and
`payout.reconciliation_completed`, list `balance_transactions?payout=` (T4), map `source` to our rows through
`destination_payment_id` (T6) and store `payout_lines`. A manual payout cannot be listed this way: show it without lines and
say so. A job re-lists the payouts of the last 7 days to heal missed webhooks.

**Step 7. Later:** the nightly reconciliation and the "Matches Stripe" row (T10), CSV export, and the `formatMoney`
negative-number fix.

### Build progress (update after each step; the screens carry Live / Static badges too)

| Step | State                                                                                                                 | What is Live on screen                                                                                                                                                                                                                                                                                       | Still Static                                                                                                                                                                                                          |
| ---- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0    | Done 2026-12-02                                                                                                       | n/a (spike, answers above)                                                                                                                                                                                                                                                                                   | n/a                                                                                                                                                                                                                   |
| 1    | Done 2026-12-02                                                                                                       | Organizer Overview: Sales, Refunded, Earnings per day, Earnings by event, Transactions tab count (`GET /api/organizer/earnings/overview`, our DB, no Stripe)                                                                                                                                                 | Balance, Paid to your bank, Recent payouts, account states, Payouts tab count, whole Transactions / Payouts / Payout detail tabs, all admin screens                                                                   |
| 2    | Done 2026-12-02                                                                                                       | Organizer Overview: Available, Pending, In transit, owed to platform, account state, payout schedule, bank label (`GET /api/organizer/earnings/balance`, Stripe)                                                                                                                                             | Paid to your bank, Recent payouts, failed-payout notice, next payout date, first-payout hold, Payouts tab count, Transactions / Payouts / Payout detail tabs, all admin screens                                       |
| 3    | Done 2026-12-02                                                                                                       | Payouts tab (list, filters, pages, count), Payout detail header, Overview: Paid to your bank, Recent payouts, failed-payout notice, Payouts tab count (`GET /api/organizer/earnings/payouts`, `.../payouts/summary`, `.../payouts/[payoutId]`, Stripe)                                                       | The payments and refunds INSIDE a payout (detail), the whole Transactions tab and its tab count on the Payouts page, all admin screens                                                                                |
| 4    | Done 2026-12-02, then corrected by 4b-1 to 4b-3 (Overview fees and the Transactions tab were from our DB, now Stripe) | Admin Overview: fees collected / returned, volume, fees per day, top organizers, fee change, platform balance, in transit, failed payout (`GET /api/admin/revenue/overview`, our DB; `.../balance`, Stripe); Transactions tab (`.../transactions`, our DB); Payouts tab and balances (`.../payouts`, Stripe) | Stripe processing cost and net revenue (shown as a dash), "Paid out?" on a transaction, the Lines column of a payout, "Matches Stripe" (Static card), the organizer Transactions tab and the payments inside a payout |
| 4b-1 | Done 2026-12-02                                                                                                       | Platform ledger gateway (`listLedgerPage`, `sumLedger` in `stripe-platform.gateway.ts`): `balanceTransactions.list` with NO account header, a date range, Stripe's `starting_after` / `ending_before` cursors                                                                                                | n/a                                                                                                                                                                                                                   |
| 4b-2 | Done 2026-12-02                                                                                                       | Admin Overview, net revenue card: fees collected, fees returned, payment and refund counts, Stripe cost, net (`GET /api/admin/revenue/stripe-summary`, Stripe's ledger). The overview response from our DB shrank to volume, per-day bars, top 3 organizers, fee change and the payment / refund counts      | Per-day bars, volume, top 3 organizers stay from our DB (a ledger line names no organizer); the organizer's net column is left out                                                                                    |
| 4b-3 | Done 2026-12-02                                                                                                       | Admin Transactions tab = Stripe ledger lines (type, amount, Stripe cost, net, pending or available), type filter, rows per page, Previous / Next with Stripe's cursors (`GET /api/admin/revenue/transactions?after=` or `?before=`)                                                                          | Search by buyer, event, organizer, "Paid out?" filter, tab count: Stripe cannot do them (D6 = B)                                                                                                                      |
| 4b-4 | Dropped 2026-12-02                                                                                                    | The "Matches Stripe" card and the "records differ" notice were built and then removed on the user's request (the earlier mismatch was the INR to USD change; the two match now). Nothing compares our records with Stripe's on screen                                                                        | n/a                                                                                                                                                                                                                   |
| 5    | Dropped 2026-12-02                                                                                                    | No new table. The user decided to read Stripe live (D5). Re-open only if 4b-3 proves too slow or too limited.                                                                                                                                                                                                |                                                                                                                                                                                                                       |

### Server-side search and paging (2026-12-23)

- **`GET /api/organizer/earnings/overview?period`** no longer returns `events`: it answers
  `summary` and `days` only. "Earnings by event" is its own read (step 1's table moved here).
- **`GET /api/organizer/earnings/events?period&search&page&pageSize`** (permission
  `PAYMENT_VIEW_EVENT`, our DB, no Stripe). `search` matches the event title (contains, ignoring
  case; `%` and `_` escaped), `pageSize` is 5, 10 or 25 (default 10). Answer:
  `{ data: [{ id, title, tickets, seats, salesCents, refundedCents, netCents }], meta: { page,
pageSize, total, totals } }`. `meta.total` counts every matching event and `meta.totals` is the
  Total row over all of them, not just the page. Sorted by net (highest first), then title, then id.
  The organizer comes from the session; a page past the end is empty.
- **`GET /api/admin/platform-fee?page&pageSize`** (permission `PLATFORM_FEE_MANAGE`) now answers one
  page of the fee history, newest first: `{ data: [fee rows], meta: { page, pageSize, total,
current, next } }`. `current` is the fee in force and `next` the scheduled change that starts
  first (both null when there is none), whatever page was asked for. `pageSize` is 5, 10 or 25
  (default 5). It replaces the old `{ current, history }` body.

### Course correction (2026-12-02, user review of Step 4)

**What was wrong.** The rule in section 2 ("what is OURS comes from our tables") was applied to the admin's money
screens, so the Overview figures (fees collected and returned, volume, per-day bars) and the whole Transactions tab were
built from `payments` and `refunds`. The admin's money is Stripe's to say: the platform ledger already has the fee we
keep (`application_fee`), Stripe's cost (`fee` on each `charge`) and the net. Because the DB has no Stripe cost, Step 4
left the Stripe cost and the net as dashes and Step 5 planned a new table to store them. That table is not needed: the
platform ledger is one read-only Stripe list.

**What was right and stays.** The platform balance (`balance.retrieve()`, no header) and the payouts list
(`payouts.list`, no header) are already Stripe. Only the Overview figures and the Transactions tab are DB.

**The correction (Step 4b).** Read the PLATFORM ledger (`stripe.balanceTransactions.list`, no `Stripe-Account` header,
filtered by `created`). The Transactions tab reads ONE page per call with Stripe's cursors; the summary reads each type
(`charge`, `refund`, `application_fee`, `application_fee_refund`) with `autoPagingToArray` up to a cap, like
`listPayouts`, and adds up. The types were measured in test mode (see below), none was guessed.

- **D5 (decided by the user 2026-12-02).** No new table. Balance, payouts and the ledger are read live from Stripe.
  This replaces the mirror recommended in D1 for the admin screens. The earnings (organizer) Transactions tab is still
  open: the same approach works with `{ stripeAccount }`, decide when its turn comes.
- **D6 (decided by the user 2026-12-02: B, with Stripe's own cursors).** Stripe cannot count, search or number pages,
  and a ledger line has no buyer or event name. The Transactions tab shows only Stripe's own fields (type, amount, Stripe
  cost, net, status, date), filters by ONE ledger type (Stripe's `type` filter), and pages with Stripe's cursors
  (`starting_after` = next, `ending_before` = previous; Stripe keeps no state, the screen keeps the cursor). No search, no
  Organizer filter, no total, no tab count. Option A (our buyer / event / organizer names on each line with ONE database
  lookup by the charge's `payment_intent`, via `expand: ["data.source"]` and `payments.stripe_payment_intent_id IN (...)`)
  is still possible later, no new table.
- **D7 (decided by the user 2026-12-02).** The Overview is built like the organizer's Earnings: what OUR records say
  (volume, per-day bars, top 3 organizers, fee change, payment / refund counts) and what STRIPE says (balance; fees
  collected and returned, Stripe's cost, the net) are separate endpoints, so a Stripe outage never hides our figures. The
  Top organizers table lists 3. Fees collected on the net revenue card come from Stripe, not from our payments table.
  There is no "Matches Stripe" card and no DB-versus-Stripe check on screen.

**Measured on the test account (2026-12-02), platform ledger.** Types seen: `charge`, `refund`, `transfer`,
`transfer_refund`, `application_fee`, `application_fee_refund` (no `payout` line yet). Summary: 10 charges (Stripe cost
$13.19), 4 refunds, 11 `application_fee` lines ($15.78), 1 `application_fee_refund` (-$0.54), so the net is $2.05.
`ending_before` returned the same lines as the first page, and `has_more` was false at the newest line.

**Checklist for the next session (tick as done).**

- [x] Step 0 spike, Steps 1 to 3 (organizer overview, balance, payouts), Step 4 balance and payouts (Stripe).
- [x] Stripe cursor paging explained and wired (`listLedgerPage`; `revenue-stripe.service.ts` `listTransactions`).
- [x] D6 and D7 decided.
- [x] 4b-0 Spike: platform ledger types written down above.
- [x] 4b-1 Gateway `listLedgerPage` and `sumLedger` in `stripe-platform.gateway.ts` (the only Stripe file).
- [x] 4b-2 Overview: `GET /api/admin/revenue/stripe-summary` (fees, cost, net, counts); `GET .../overview` reduced to
      what our records say; Top organizers limited to 3.
- [x] 4b-3 Transactions tab from the ledger, Previous / Next; 503 when Stripe does not answer.
- [x] 4b-4 "Matches Stripe" built then removed on request.
- [x] DB transaction queries removed from `revenue.repository.ts`; `cursorPaginated` added to `core/http`.
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm test` green (7,524 tests).
- [ ] **Try it in the browser** (`/admin/revenue`, `/admin/revenue/transactions`): the numbers, Next and Previous, a type
      filter, and the "Stripe is not answering" states (stop the network or use a bad key).
- [ ] Remove dead helpers left from the old Transactions view in `utils/revenue-view.ts` (`filterTransactions`,
      `hasActiveTransactionFilters`, `describeTransactionFilters`, `TransactionFilters`) and their tests; they are only used
      by their own tests now.
- [ ] Per-day "Fees collected" bars still come from our DB; they could be grouped from the ledger by day if the user wants
      every fee figure from Stripe.
- [ ] A range with more than 2,000 lines of one type shows "too many Stripe lines" (`MAX_LEDGER_LINES_PER_TYPE`): raise it
      or group by day if a real range hits it.
- [x] (2026-12-02) Stripe cursors (`after` / `before`) on all four lists: admin Transactions, admin Payouts, organizer
      Transactions (new: `GET /api/organizer/earnings/transactions`, the organizer's own ledger, lines `payment`,
      `payment_refund`, `payout`; "You receive" = the line's `net`) and organizer Payouts. Previous / Next and rows per page
      only; no search, no total. The organizer lists read ONLY the open payout account (else the newest closed one) and say
      "earlier, closed payout account not listed" when one exists.
- [x] (2026-12-02) Tab counts removed everywhere (admin and organizer): Stripe cannot count its lists. Dropped `countTransactions`
      from the earnings repository, `transactionCount` from the overview DTOs, the all-payouts `payoutCount` / `truncated`
      from the payouts summary. Kept: "N payouts reached your bank" (paid payouts in the period).
- [x] (2026-12-04) Payout interval, read from Stripe Balance Settings, shown Live on both sides. Organizer: a "Payout
      interval" tile in "Where your money is" (`scheduleLabel` of `GET /api/organizer/earnings/balance`, called AS the
      connected account). Admin: a "Payout interval" tile on the Payouts tab (`scheduleLabel` of `GET /api/admin/revenue/balance`,
      `balanceSettings.retrieve()` with NO account header = the platform's own schedule). The label code and the
      Stripe-to-view mapper (`toPayoutScheduleView`) are shared in `src/core/stripe/`.
- [x] (2026-12-04) Change the payout interval (`stripe.balanceSettings.update`, only `payments.payouts.schedule`).
      Organizer: `PUT /api/organizer/earnings/payout-schedule` (permission `PAYOUT_ACCOUNT_MANAGE_OWN`, the account is
      the organizer's OPEN active payout account from our rows, never from the request). Admin:
      `PUT /api/admin/revenue/payout-schedule` (new permission `PLATFORM_PAYOUT_SCHEDULE_MANAGE`, the platform's own
      account, no header; run `pnpm db:seed` so the permission row and the admin link exist). Body: `daily`, `weekly` +
      one weekday, or `monthly` + one day 1-31; `manual` is never offered (no screen could send a manual payout);
      unknown fields are rejected. The answer is what Stripe says AFTER the change. Stripe refusing gives 409
      `PAYOUT_SCHEDULE_REJECTED`, no active account gives 409 `PAYOUT_ACCOUNT_NOT_ACTIVE`, Stripe down gives 503; none
      of them changes anything. UI: one shared `PayoutScheduleDialog` (preview in words, "No change to save"), opened
      from "Change interval" under the Payout interval tile on the organizer Earnings overview and the admin Payouts
      tab (not on the admin Revenue overview, removed on request). **Not yet proven against Stripe:** Step 0 never tried writing the schedule
      for a recipient-only v2 connected account; try it once in test mode.
- [ ] Verify by hand: Stripe's `status=in_transit` payout filter (accepted without error, unverified: the test platform has no
      payouts), and a payout list on a real organizer with two accounts.
- [ ] The payments inside a payout (payout detail) and the payout detail page still use numbered pages on a sample; CSV export
      (Step 7).

Step 4 notes: the admin reads the WHOLE platform, so PAYMENT_VIEW_ALL guards all four routes and no query is limited to
one organizer. Range = whole India days, both ends included, at most 12 months (`revenue-range.ts`, shared by the server
and the screens). Fees returned use `splitRefund` (an organizer's cancel gives the fee back; a buyer's does not).
`stripeCostCents` and `netCents` are `null`, never zero: Stripe's cost is only known from balance transactions, which
Step 5 stores. The platform balance and payouts use the SAME Stripe objects as the organizer's (`balance.retrieve()`,
`payouts.list()`) but with NO `Stripe-Account` header, so Stripe answers with EventSphere's own ledger; the platform
gateway lives in this feature (features never import each other's server code). Measured on the test account: available
$3.21 and pending −$1.17, so a pending balance below zero is real and is shown as `−$1.17`. A Stripe failure on the
balance gives `stripe: "unavailable"` (200, no figures); on the payouts list it gives 503. Verified against the dev
database: 3 payments, 10,500 cents of fees, 50,500 of volume and the $50 to $5 fee change on 30 Nov all match direct SQL.
Not done: the nightly "Matches Stripe" job (Step 7), the lines inside a platform payout, and `payoutCount` on the Overview
tab (it would need a payouts read there too).

Step 3 notes: Stripe lists payouts by cursor only (no total, no numbered pages), so the server reads the organizer's
payouts (newest first, up to 500 per account, `autoPagingToArray`) and applies status, period and the page itself; the
list says when it was cut (`truncated`). `in_transit` cannot be a Stripe filter, so status is filtered in memory.
Ownership (T5): the payout id in the URL is looked up AS each of the organizer's own accounts with `payouts.retrieve(id,
{ expand: ["destination"] }, { stripeAccount })`; "No such payout" (`resource_missing`) gives 404, the same for another
organizer's id and an unknown one. An OPEN account Stripe cannot read gives 503 (never a half list or a false 404); a
closed one is skipped. D2 decided: the Stripe `po_...` id is in the URL, validated by a regex, behind the permission and
ownership check. Failed payouts: Stripe's `failure_code` is turned into OUR sentence (`payout-failure.ts`, own-keys
lookup, general sentence for a new code); `failure_message` is never shown. "Paid to your bank" = paid payouts whose
arrival day is in the period. A failed payout is warned about only if no newer payout is pending, in transit or paid.
Not done: a failing payout in test mode (needs a test bank number on the connected account), so the `failure_code`
table follows Stripe's documented list and is covered by unit tests only. A manual payout's lines cannot be listed by
Stripe (Step 0), so the detail's lines card says "not shown yet" and is marked Static for Step 6.

Step 2 notes: the balance is its OWN endpoint (not inside the overview as first planned), so a Stripe outage never hides
the sales from our database and a period change does not call Stripe again. Stripe calls (all `{ stripeAccount }`):
`balance.retrieve` (available, pending), `payouts.list` with `expand: ["data.destination"]` (in transit = status
`pending` or `in_transit`; bank label), `balanceSettings.retrieve` (schedule label; open account only; its failure only
empties the label). All of the organizer's `acct_` rows are read (closed ones too); an open account that fails, or no
readable account at all, answers `stripe: "unavailable"` with no figures. A balance below zero becomes "owed to the
platform" (available and pending never show below zero). Account state comes from our own row
(`payout-account-state.ts`). Not wired because Stripe gives no date for it: next payout date and first-payout hold.
Known limit: the "last good time" is not kept when Stripe fails (the screen says it is not answering); `formatMoney`
negative fix is still Step 7.

Step 1 notes: `splitRefund` moved to `src/core/money/refund-split.ts` (payment-history re-exports it). The organizer is
found from the session in `earnings.repository.ts`, never from the request. The chart lists every day from the first
day to today when the span is 120 days or less, else only days with activity (`earnings-range.ts`). "Custom range" is
no longer offered on the period select (no date inputs yet).

### Pitfalls

- `formatMoney` prints negative cents as `$-119.-40`: use `formatSigned` / `formatExact` for refunds and net.
- Never take an `acct_` or a payout id from the request without the ownership check (T5). A restricted key needs `balance_read`.
- Stripe amounts are already cents: never multiply or divide. `available_on` and `arrival_date` are unix SECONDS.
- A Stripe failure must not become `0`: the screen says "Stripe is not answering" with the last good time.
- Dedupe every webhook on `evt_` in the same transaction as the change; handle out-of-order events.
- Do not call Stripe inside a database transaction. Do not log the Stripe payload.
- One list call per page: a page that calls Stripe once per row (N+1) is a bug.
- Organizer payout events arrive only if the destination is on the Connected accounts scope.
- Closed organizer accounts still own old payouts: query all of the organizer's `acct_` ids.

### Acceptance (per screen)

Organizer: the overview numbers equal the sum of our rows for the range; the balance matches the Stripe Dashboard of the
test account; the payout list and detail match `stripe payouts list`; a failed test payout shows its banner; another
organizer's payout id gives 404. Admin: fees equal `sum(platform_fee_amount)`; Stripe cost equals the charges' `fee`; the
platform balance equals the Dashboard. Tests: Zod DTO parse tests, service tests with the gateway mocked, route tests
(permission, 401/403, validation), hook tests, and the existing screen tests moved from sample data to a mocked API.
`pnpm typecheck`, `pnpm lint` and `pnpm test` stay green.

### Not stated by the docs (Step 0 answers them)

Header support for recipient-only v2 on Payouts; schedule control for such accounts; the connected account's line `type` for
the destination payment; the full `failure_code` list; whether Express counts in `connect_reserved`; the test-mode
availability delay.
