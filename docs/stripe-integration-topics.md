# Stripe integration – topics to learn and implement

Covers PAY-1, REG-5, REG-6, REG-7, and the paid side of REG-2 / REG-3 (see
[requirements-catalog.md](requirements-catalog.md)). Written 2026-11-23.

**We do NOT use the Stripe Checkout page** (the hosted redirect). We use the production integration
for a custom flow: **PaymentIntents API on the server + Payment Element (Stripe.js / Elements) on our
own page + webhooks as the source of truth.** This overrides the older
`.claude/skills/payments-stripe` skill, which still describes Checkout Sessions.

Test mode only, no live keys. Stripe docs change often: check each page before coding and say so if
something here no longer matches.

## Progress (this is the one file to follow for everything Stripe)

Updated 2026-11-26. Other Stripe documents: [payments-schema.md](payments-schema.md) (tables),
[payment-refund-flow.md](payment-refund-flow.md) (refund rules).

| Part                                           | Status             | Notes                                                                              |
| ---------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------- |
| A. Connect payout accounts (PAY-1)             | **Done**           | See "Part A" below. Replace and the payments-waiting 409 still to try              |
| A2. Customer and saved cards (PAY-2)           | **Done**           | See "Part A2" below. Not yet tried in a browser against real Stripe                |
| B. Platform fee (REG-8)                        | Done, not tried    | Admin page and API done; public read `GET /api/platform-fee` added                 |
| C. Payment flow: topics 1 to 10 (REG-5, REG-6) | Todo               | Starts with topic 2 (`payments` table already exists) and topic 5                  |
| D. Cancel, refund, history: topics 11 and 13   | Todo               | Needs the payout account to be connected (refunds reverse transfers)               |
| E. Live push, deploy, monitoring: 12 and 16    | Todo               | Register the Vercel webhook destinations at deploy time                            |
| F. Earnings, revenue and payouts (Phase 3)     | UI built, API todo | Organizer `/organizer/earnings`, admin `/admin/revenue`, sample data. Topics below |

## Part A: Connect payout accounts (PAY-1), completed

Every paid ticket must reach the organizer, so before any payment exists an organizer connects
their own Stripe account. The payment flow below then creates **destination charges**: the
PaymentIntent carries `transfer_data.destination` (the organizer's `acct_`) and the platform fee
stays with us. Checks `transfers_enabled` and not `disconnected_at` before every payment.

**What was built and tested**

- **Account type:** Accounts v2, recipient configuration only, Express dashboard, US platform,
  test mode. The platform (not the organizer) collects fees and carries losses, which needs the
  Dashboard → Settings → Connect → Platform profile to say "platform collects then distributes"
  and acknowledge the negative balance liability.
- **Layers:** route → `payoutAccountService` → repository → `stripe-connect.gateway.ts` (the only
  file that calls Stripe for Connect) and `stripe.client.ts` (the one `Stripe` instance).
- **Routes:** `GET /api/me/payout-account`, `POST` (start or continue onboarding, returns a new
  single-use link each time, so "link expired" is the same call), `DELETE` (disconnect = pause),
  `POST …/sync`, `…/dashboard-link`, `…/reconnect`, `…/replace`; `GET /api/admin/payout-accounts`
  (read only, `PAYMENT_VIEW_ALL`); public `GET /api/platform-fee`.
- **Webhook:** `POST /api/webhooks/stripe-connect` receives v2 **thin events** (account updated,
  closed, recipient capability and requirements changes), verifies the signature on the raw body,
  then reads the account from Stripe and saves the flags. Duplicate events are ignored by
  `stripe_webhook_events`; transient failures answer 5xx so Stripe retries. Tried locally with
  `stripe listen --all-thin --forward-to localhost:3000/api/webhooks/stripe-connect`.
- **Status is derived, never stored:** not started, not ready, being verified, restricted, active,
  disconnected (`organizerPayoutStateOf`, used by the organizer page and the admin list alike).
- **Disconnect, reconnect, replace:** disconnect only sets `disconnected_at` in our database
  (Stripe is untouched). Reconnect clears it and re-reads Stripe: same account, no new onboarding.
  Replace closes the account on Stripe (the request must list the account's
  `applied_configurations`), sets `closed_at`, keeps the old row as history and creates a new
  account. One open row per organizer is enforced by a partial unique index.
- **Screens:** organizer `/organizer/payout` (connect, continue, fix, refresh, dashboard in a new
  tab, disconnect, reconnect, replace; skeleton while syncing; handles `?stripe=return` and
  `?stripe=refresh`), admin `/admin/payout-accounts` (five tabs), and a "How you get paid" card
  that reads the platform fee in force.
- **Migrations:** `0011` to `0015` (payments schema, customer id on users, `disconnected_at`,
  `transfers_enabled` rename, `closed_at` and the open-account index).

**Left over from Part A**

- Try Replace once in test mode (fixed in the gateway, not yet seen working).
- Refuse disconnect and replace with 409 while payments are waiting (needs the checkout).
- Optional: mirror a disconnect to Stripe by deactivating the recipient configuration.
- Deploy: register a thin-event destination for the Vercel URL and set
  `STRIPE_CONNECT_WEBHOOK_SECRET` there (the Vercel secret differs from the CLI one).

## Part A2: Stripe Customer and saved cards (PAY-2), completed

Phases 2B and 2C of [payment-refund-flow.md](payment-refund-flow.md). A buyer gets one Stripe
Customer, made only when it is first needed, and can keep cards for checkout without paying. A saved
card is only charged when the person confirms a payment: no autopay, the SetupIntent uses
`usage: "on_session"`, never `off_session`.

**What was built and tested**

- **Who:** permission `PAYMENT_CHECKOUT`, held only by the `user` and `speaker` roles. An organizer or
  admin cannot register or pay, so they never get a Customer. (A speaker is free for their own event
  and its sessions: done in Phase 5, where a speaker of the event books its other paid sessions with
  no payment.)
- **Customer, race-safe:** `stripeCustomerService.getOrCreateStripeCustomer(userId)` creates the
  Customer with idempotency key `customer:<userId>`, then claims it with `UPDATE users SET
stripe_customer_id = … WHERE stripe_customer_id IS NULL`. The loser of a race re-reads the winner's
  id. Stripe is never called inside a database transaction. `findStripeCustomerId` never creates one
  (listing cards for a user with no Customer is an empty list). `POST /api/me/stripe-customer`
  answers `{ ready: true }` and never the id.
- **Layers:** route → `paymentMethodService` / `stripeCustomerService` → `stripe-payment-method.gateway.ts`,
  `stripe-customer.gateway.ts` and the customer repository. Stripe failures become 503
  `STRIPE_UNAVAILABLE`; the card brand, last four digits and expiry are the only card data we ever
  return (`SavedCardDto`: no fingerprint, no `cus_`, no ownership).
- **Routes (all `PAYMENT_CHECKOUT`):** `GET /api/me/payment-methods` (list, newest first),
  `POST …/setup` (starts a SetupIntent, returns the one-time `clientSecret`; 409 `CARD_LIMIT_REACHED`
  at 5), `POST …/setup/complete` (body `{ setupIntentId: "seti_…" }`, see below), `DELETE …/:id`
  (detach; the card must belong to the caller's Customer, otherwise 404 so ids cannot be probed).
- **Same card twice:** after the browser confirms, `…/setup/complete` compares the new card's Stripe
  **fingerprint** with the user's other cards. Same number and the old copy expires the same or later:
  the new copy is detached and the answer is 409 `CARD_ALREADY_SAVED`. The new copy expires later (a
  renewed card): the old copy is detached and the answer is `renewed`. Otherwise `saved`. The list
  also hides duplicates, as a safety net if the browser closed before the follow-up call.
- **Screen:** its own page `/saved-cards` (sidebar link "Saved cards" under "My activity"), following
  the Design boards SavedCards, SavedCardsAdd, SavedCardsRemove and PaymentMethodStates. Stripe's
  **Payment Element** (card only, no Link, no wallets) restyled with the Appearance API to our tokens,
  an inline add panel, a masked card row with a brand mark and an Expired badge, a remove
  confirmation, skeleton, error with retry and empty state. There is no default card.
- **3-D Secure:** the in-page pop-up is handled by `confirmSetup({ redirect: "if_required" })`. When a
  bank needs a full page, Stripe returns to `/saved-cards?setup_intent=…&redirect_status=…`;
  `useSetupReturn` finishes the save (or shows the failure), then removes the parameters with
  `router.replace` (no full page reload). The id is checked for shape and the server still checks it
  belongs to the caller.
- **Migrations:** none (`users.stripe_customer_id` already exists from `0012`).

**Left over from Part A2**

- Try it once in a browser against Stripe test mode: card `4242…`, 3-D Secure card
  `4000 0027 6000 3184`, the same card twice, remove. Nothing here has run against real Stripe yet.
- The SetupIntent is created with `allowed_payment_method_types: ["card"]` (the name in the installed
  SDK types). Check in the Stripe dashboard (Developers → Logs → `POST /v1/setup_intents`) that the
  Payment Element shows no Bank tab; if it does, turn Bank and Link off under Settings → Payment
  methods.
- Webhook `setup_intent.succeeded`: remove a duplicate card even when the browser never made the
  follow-up call (goes with the payment webhook, Part C).
- The cardholder name is not saved or shown. The "My payments" breadcrumb is a label until REG-7.
- Phase 3 reads `findStripeCustomerId` / `getOrCreateStripeCustomer` and lets the buyer pick one of
  these cards.

**Two webhook destinations in total.** Part A uses the thin-event one above. Part C adds a second,
snapshot one for payment events (`/api/webhooks/stripe-payment`, topic 9; env
`STRIPE_PAYMENT_WEBHOOK_SECRET`), each with its own `whsec_`.

## Part F: Earnings, revenue and payouts (Phase 3), topics to learn

Written 2026-12-01. The screens exist on sample data (feature `earnings` for the organizer,
`platform-revenue` for the admin). The API is NOT built: the user wants to understand Balance and
Balance transactions first. Every link below was fetched on 2026-12-01; where a page did not say
something, it is listed under "Not stated: verify in test mode", never assumed.

**Three objects, in one picture.** A **Balance** says how much money an account has right now
(`available`, `pending`). A **Balance transaction** is one line in that account's ledger (a charge,
a fee, a transfer, a refund, a payout), so the balance is the sum of its lines. A **Payout** is a
transfer from a Stripe balance to a bank account; it is itself a line in the ledger and carries every
line that became available since the previous one. There are TWO ledgers: the **platform's** (EventSphere:
charge, `application_fee`, `transfer` out, Stripe's fee) and each **organizer's connected account** (the
money received and its payouts). A call is made on the platform by default and on an organizer by adding
the `Stripe-Account: acct_...` header.

| Screen                                                                    | Where its numbers come from                                                                   |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Organizer: sales, refunded, earnings per day, earnings by event           | OUR `payments` and `refunds` tables (the price, never the platform fee)                       |
| Organizer: available, pending, in transit                                 | Stripe **Balance** of the connected account                                                   |
| Organizer: Transactions tab (and "pending / available / paid out")        | Stripe **balance transactions** of the connected account                                      |
| Organizer: Payouts tab, payout detail, its status                         | Stripe **payouts** of the connected account, and balance transactions filtered by that payout |
| Admin: fees collected and returned, volume, top organizers, per-day chart | OUR tables (the fee saved on each payment)                                                    |
| Admin: Stripe processing cost                                             | The fee on each charge's Stripe **balance transaction**                                       |
| Admin: platform balance, in transit, payouts to the platform bank         | Stripe **Balance** and **payouts** of the PLATFORM account                                    |
| Admin: "Matches Stripe"                                                   | A nightly job comparing our totals with Stripe's                                              |

### F1. Balance (both)

`available` and `pending` are arrays with one entry per currency; there is also `connect_reserved`,
`instant_available` and others. The organizer's "Available to pay out" and "Pending" are the connected
account's balance; the admin's "Platform balance" is the platform's.

- Balance object: https://docs.stripe.com/api/balance/balance_object
- Retrieve balance (it answers for whoever authenticated the request): https://docs.stripe.com/api/balance/balance_retrieve
- Calling as a connected account, `Stripe-Account` header: https://docs.stripe.com/connect/authentication
- Platform vs connected balances, negative balances, who carries losses (`losses_collector`):
  https://docs.stripe.com/connect/account-balances

### F2. Balance transactions (both): the ledger

Fields we use: `amount`, `fee`, `fee_details`, `net`, `type`, `status` (`available` or `pending`),
`available_on` (the day pending money becomes available), `created`, `source`, `currency`,
`exchange_rate`. The `type` values that matter here: `charge`, `application_fee`,
`application_fee_refund`, `transfer`, `transfer_failure`, `transfer_refund`, `payment_refund`, `refund`,
`stripe_fee`, `payout`, `reserve_transaction`. List filters: `payout`, `source`, `type`, `created`, `currency`.

- Object and all types: https://docs.stripe.com/api/balance_transactions/object
- List (filters, paging 1 to 100): https://docs.stripe.com/api/balance_transactions/list
- What each type means: https://docs.stripe.com/reports/balance-transaction-types
- Admin's "Stripe cost" per payment: the charge's `balance_transaction` (its `fee`). Charge object:
  https://docs.stripe.com/api/charges/object

### F3. Payouts (both)

The **status** is one of `pending`, `in_transit`, `paid`, `failed`, `canceled` (the screens show In
transit, Paid and Failed). Also `arrival_date` ("Arrives Wed 2 Dec", adjusted for weekends), `automatic`,
`method`, `type`, `destination` (the bank), `failure_code` and `failure_message` (only on a failed one),
`balance_transaction`, `reconciliation_status`. Listing filters: `status` (`in_transit` is not a filter
value), `arrival_date`, `created`, `destination`.

- Payout object and statuses: https://docs.stripe.com/api/payouts/object
- List payouts: https://docs.stripe.com/api/payouts/list
- How payouts work: https://docs.stripe.com/payouts
- Connected-account payouts (daily rolling, who schedules, events): https://docs.stripe.com/connect/payouts-connected-accounts
- Negative balances block payouts: https://docs.stripe.com/connect/account-balances

### F4. The payments inside one payout (organizer's payout detail, admin's "Lines")

`GET /v1/balance_transactions?payout=po_...`, with `Stripe-Account` for an organizer. **Stripe says this
works only for AUTOMATIC payouts** ("This only works for the connected account's automatic payouts");
a manual payout must be reconciled by the platform. A restricted key needs `balance_read` (and
`application_fee_read` to expand the source of fee lines).

- Payout reconciliation: https://docs.stripe.com/payouts/reconciliation
- Reports (nightly "Matches Stripe", CSV exports): https://docs.stripe.com/reports/payout-reconciliation

### F5. Payout schedule ("Weekly on Fridays")

For Accounts v2 the schedule lives in **Balance Settings**, `payments.payouts.schedule` (`interval`:
manual, daily, weekly, monthly), not in `settings.payouts` of v1. For accounts with the Express dashboard
the platform can schedule automatic payouts.

- https://docs.stripe.com/connect/manage-payout-schedule

### F6. Fees and transfers of a destination charge (admin's fee and the organizer's amount)

One payment is one **destination charge** on the platform: the whole charge goes to the connected
account's pending balance, the `application_fee_amount` is moved to the platform, and Stripe's processing
fee comes out of the platform balance. Our refunds already use `reverse_transfer` and `refund_application_fee`.

- Destination charges, fee flow and refunds: https://docs.stripe.com/connect/destination-charges
- Application Fee object (`amount`, `amount_refunded`, `refunded`): https://docs.stripe.com/api/application_fees/object
- Transfer object (`amount`, `amount_reversed`, `reversed`, `destination_payment`): https://docs.stripe.com/api/transfers/object

### F7. Webhooks for payouts and balance

`payout.created`, `payout.updated`, `payout.paid`, `payout.failed`, `payout.canceled`,
`payout.reconciliation_completed` (when the lines of an automatic payout can be queried) and
`balance.available` (not fired for negative transactions) exist. An organizer's payout events need a
destination on the **Connected accounts** scope; the platform's own on **Your account**. For Accounts v2,
payouts send only these v1 events (no v2 equivalent). Our existing thin-event endpoint is for account
changes; payout events need a second, snapshot endpoint.

- Event types: https://docs.stripe.com/api/events/types
- Connect webhooks, scopes: https://docs.stripe.com/connect/webhooks

### F8. Currency and exchange rate

The platform is US and charges in USD (earlier test payments were INR). If the charge currency differs
from the settlement currency Stripe converts it; the balance transaction carries `exchange_rate`.

- https://docs.stripe.com/currencies

### F9. Testing payouts

Test bank-account numbers that make a payout fail, and how to trigger one, are on the Connect testing
page. Warning from that page: a connected account created in LIVE mode with Accounts v2 exists only in
live mode, and a sandbox key cannot call it, including with the `Stripe-Account` header.

- https://docs.stripe.com/connect/testing

### Not stated by the Stripe pages: verify in test mode before building

1. Whether the Balance and Payouts APIs accept `Stripe-Account` for an account created through Accounts
   v2 with only the **recipient** configuration (the docs show the header for Balance and for balance
   transactions, not for Payouts and not for recipient-only v2).
2. Whether a recipient-only v2 account may have its payout schedule set by the platform (the page says
   platforms that manage fraud and dispute liability or have platform controls can).
3. Which balance-transaction type the connected account shows for the destination payment (the docs
   give no per-account table; the platform side is `charge`, `application_fee`, `transfer`, `stripe_fee`).
4. The full list of payout `failure_code` values (the failures URL serves the Payout object page).
5. Whether Express accounts count in `connect_reserved`.
6. What the Balance and payouts look like in test mode right after a test payment (availability delay).

### Decisions to make with the user before the API (Phase 3)

- Read Stripe live on each page load, or store payouts and balance-transaction snapshots in our
  database (faster, searchable, needs webhooks and a backfill)? The screens already show "numbers from
  11:42" and "Stripe is not answering", which suit a cache.
- Our own ids in URLs: the design shows `po_...` ids; the payments docs say a DTO never carries a Stripe id.
- Exports (CSV) and the nightly reconciliation job: Phase 3 or later.

---

## The flow in one picture

```
Browser                         Our server                        Stripe
  | 1 click "Pay"                  |                                 |
  |------------------------------->| 2 transaction: seat hold +      |
  |                                |   registration pending_payment  |
  |                                | 3 create PaymentIntent -------->| (amount from OUR database)
  |<-- 4 client_secret ------------|<--------------------------------|
  | 5 Payment Element renders      |                                 |
  | 6 stripe.confirmPayment() ---------------------------------------->| card, 3-D Secure
  |<-- 7 redirect to return_url ----------------------------------------|
  |                                |<-- 8 webhook payment_intent.succeeded (signed)
  |                                | 9 transaction: payment succeeded,|
  |                                |   registration registered        |
  | 10 return page reads OUR DB (poll or live push) -> "You're in"   |
```

Rule that never changes: **the redirect and the browser say nothing about money. Only the verified
webhook (or a server-side retrieve of the PaymentIntent) confirms a payment.**

## Checkout page vs what we build

| Topic         | Checkout Session (not used)   | PaymentIntent + Payment Element (used)                  |
| ------------- | ----------------------------- | ------------------------------------------------------- |
| Payment page  | Stripe hosted, leaves our app | Our page, Stripe's secure iframe inside it              |
| Server object | Checkout Session              | PaymentIntent (one per registration attempt)            |
| Client secret | none (redirect URL)           | `client_secret`, given to the browser                   |
| Our work      | little                        | seat hold, status, retry, 3DS return, UI states         |
| Card data     | never touches us              | still never touches us (iframe), same PCI scope (SAQ A) |

---

## Topics, in the order we implement them

### 0. Mental model: PaymentIntent lifecycle

One PaymentIntent tracks one attempt to collect one amount. States: `requires_payment_method` →
`requires_confirmation` → `requires_action` (3DS) → `processing` → `succeeded` | `canceled`. A failed
card goes back to `requires_payment_method` (same intent, retry allowed).

- Payment Intents overview: https://docs.stripe.com/payments/payment-intents
- Lifecycle and statuses: https://docs.stripe.com/payments/paymentintents/lifecycle
- Verifying status: https://docs.stripe.com/payments/payment-intents/verifying-status
- API reference (object): https://docs.stripe.com/api/payment_intents/object

### 1. Account, keys, environment, SDK

Stripe test account, publishable key (`pk_test_…`, safe in the browser) and secret key (`sk_test_…`,
server only, never in `NEXT_PUBLIC_*`), the webhook secret (`whsec_…`). Add them to the Zod-validated
`src/config/env.ts`. Install `stripe` (server) and `@stripe/stripe-js` + `@stripe/react-stripe-js`
(client). Pin the API version in the client wrapper.

- API keys: https://docs.stripe.com/keys
- Key best practices: https://docs.stripe.com/keys-best-practices
- Node SDK: https://github.com/stripe/stripe-node
- API versioning: https://docs.stripe.com/api/versioning
- Stripe.js loading (`loadStripe`): https://docs.stripe.com/sdks/stripejs-react

### 2. Data model (Drizzle tables + migration)

To decide in QnA, but the pieces are: a `payments` table (one row per PaymentIntent: registration,
user, event, amount, currency, `stripe_payment_intent_id` unique, status, failure code, timestamps),
a **webhook event log** table (Stripe `event.id` primary key, type, processed_at: this is the
idempotency gate), a way to say "seat held but not paid" on a registration (status and hold expiry),
and refund rows. Money is always integer minor units (paise).

- Metadata (link our ids to Stripe objects): https://docs.stripe.com/metadata
- Currencies and minor units: https://docs.stripe.com/currencies
- Drizzle: use `/design-table payments` when we get there.

### 3. Money rules (server decides the price)

Price comes from `events.ticket_price` / `sessions.price` (paise, currency from the event, default
INR). The client never sends an amount. Open question: event ticket and paid sessions in one
PaymentIntent (cart) or one each. Also the existing `priceFor` rule: a speaker of the event is
complimentary and never reaches Stripe.

- Currencies, minimum amounts: https://docs.stripe.com/currencies
- India accounts (description, customer name and address rules for card payments): https://docs.stripe.com/india-accept-international-payments (check this page: it applies to INR and Indian accounts)

### 4. Stripe client wrapper (server only)

**Started in Part A:** `src/features/payments/server/stripe.client.ts` (the one `Stripe` instance)
and `stripe-connect.gateway.ts` (Connect calls, wrapped by `withStripe` which logs and throws a
generic 503). Payment methods get their own gateway file the same way.

`src/features/payments/server/stripe-client.ts` with `import "server-only"`: the one place that
imports `stripe`, the one place tests mock. Typed methods such as `createPaymentIntent`,
`retrievePaymentIntent`, `cancelPaymentIntent`, `createRefund`, `constructWebhookEvent`. Errors map to
our domain errors and go to Sentry without card or personal data.

- Error handling: https://docs.stripe.com/error-handling
- Error codes: https://docs.stripe.com/error-codes

### 5. Starting a payment (REG-5, server side)

Paid registration becomes a 2-step server action: (a) transaction: seat check + registration in a
"waiting for payment" state with an expiry (same locking as today's register); (b) **outside the
transaction**, create the PaymentIntent with `amount` from the DB, `currency`, `metadata`
(`registrationId`, `userId`, `eventId`), `automatic_payment_methods: { enabled: true }`, and an
**idempotency key** (the registration or attempt id); store the row and return `client_secret`. If the
user comes back, **reuse** the open PaymentIntent instead of creating a second one.

- Accept a payment (Payment Element, web): https://docs.stripe.com/payments/accept-a-payment?platform=web&ui=elements
- Create a PaymentIntent: https://docs.stripe.com/api/payment_intents/create
- Retrieve / update a PaymentIntent: https://docs.stripe.com/api/payment_intents/retrieve , https://docs.stripe.com/api/payment_intents/update
- Idempotent requests: https://docs.stripe.com/api/idempotent_requests
- Payment methods (what "automatic" turns on): https://docs.stripe.com/payments/payment-methods/overview

### 6. Seat hold and expiry

A held seat that is never paid must be released, or the event looks sold out. Options: lazy release
(count only unexpired holds), a Vercel Cron sweep, and cancelling the PaymentIntent when the hold
expires or the user cancels. Pitfall: the user pays at the last second, after our release, so the
webhook handler must handle "payment succeeded for an expired hold" (re-take the seat if free, else
refund automatically).

- Cancel a PaymentIntent: https://docs.stripe.com/api/payment_intents/cancel
- Vercel Cron: https://vercel.com/docs/cron-jobs

### 7. Payment page UI (Payment Element)

Our own route (for example `/events/[slug]/checkout`). `loadStripe` once, `<Elements stripe options={{ clientSecret, appearance }}>`,
`<PaymentElement />`, a pay button that calls `stripe.confirmPayment({ elements, confirmParams: { return_url } })`.
States to build (ERR-\*): loading the intent, ready, submitting, card error (inline, retry), 3DS
redirect, expired hold, already paid, network lost. Match the design tokens with the Appearance API.

- Payment Element: https://docs.stripe.com/payments/payment-element
- `confirmPayment`: https://docs.stripe.com/js/payment_intents/confirm_payment
- Elements object and `create('payment')`: https://docs.stripe.com/js/elements_object/create_payment_element
- React components: https://docs.stripe.com/sdks/stripejs-react
- Appearance API: https://docs.stripe.com/elements/appearance-api
- 3-D Secure / authentication: https://docs.stripe.com/payments/3d-secure
- Decline codes (messages to show): https://docs.stripe.com/declines/codes

### 8. Return page and confirmation (REG-6)

`return_url` carries `payment_intent` and `payment_intent_client_secret` in the query string. The page
may call `stripe.retrievePaymentIntent` for a quick message, but **the real status comes from our
database** (owner only). If the webhook is late show "Confirming your payment…" and poll briefly (or
use the live push of topic 12). Never mark anything paid from the URL.

- `retrievePaymentIntent`: https://docs.stripe.com/js/payment_intents/retrieve_payment_intent
- Verifying status: https://docs.stripe.com/payments/payment-intents/verifying-status

### 9. Webhooks (REG-5): the source of truth

(`POST /api/webhooks/stripe-connect` for account events already exists, see Part A; this is the
second route, for payments.) `POST /api/webhooks/stripe-payment`: read the **raw body** (`await req.text()`), verify the `Stripe-Signature`
header with the endpoint secret, answer 400 on a bad signature, 2xx fast otherwise. Events we handle:
`payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.canceled`,
`charge.refunded` (and `charge.dispute.created` later). **Idempotent**: insert the Stripe `event.id`
into the webhook log first, inside the same transaction as the state change; a duplicate delivery
does nothing. Guard transitions (never move a paid payment back), handle out-of-order delivery, check
`amount_received` equals our row before confirming. Stripe retries for up to 3 days.

- Webhooks guide: https://docs.stripe.com/webhooks
- Signature verification: https://docs.stripe.com/webhooks/signature
- Event types: https://docs.stripe.com/api/events/types
- Duplicate events and retries: https://docs.stripe.com/webhooks#handle-duplicate-events
- Next.js route handler + raw body: read `node_modules/next/dist/docs/` first (CLAUDE.md rule), and the existing `route()` helper in `src/core/http`.

### 10. Failures and retries

`payment_failed` keeps the registration waiting; the user retries on the **same** PaymentIntent until
the hold expires. User closes the tab: hold expires, seat returns. Declined, insufficient funds,
authentication failed, processing delay (some methods are async, hence `processing`), duplicate
click (idempotency + a disabled button). Give each its own user message.

- Declines: https://docs.stripe.com/declines
- Test cards for each case: https://docs.stripe.com/testing

### 11. Cancel and refund (paid side of REG-2)

Decide the policy in QnA (refund window, full or none, who pays fees). Cancelling a paid registration
before the event: create a refund (`payment_intent` + our idempotency key), mark the registration
cancelled and free the seat in one transaction, record the refund row, confirm via `charge.refunded`.
Organizer cancels a session or event: bulk refunds (this is already listed open in
`docs/remaining-work.md`: "refund paid tickets once Stripe exists"). Cancelling an unpaid hold:
cancel the PaymentIntent instead.

- Refunds: https://docs.stripe.com/refunds
- Create a refund: https://docs.stripe.com/api/refunds/create
- Refund object: https://docs.stripe.com/api/refunds/object

### 12. Live payment status to the browser (SSE, optional)

Instead of polling on the return page, push "payment confirmed" over the SSE route the project
already plans (NOTIF-\*, `realtime-sse` skill). Decide in QnA: polling first, SSE later.

- Next.js: read `node_modules/next/dist/docs/` for streaming responses in Route Handlers.
- MDN Server-sent events: https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events

### 13. Transaction history and receipts (REG-7)

`GET /api/me/transactions`: the user's payments and refunds (event, amount, status, date, receipt
link), DTOs only, never Stripe ids or raw objects. Receipt: use the charge's `receipt_url`, or let
Stripe email receipts (`receipt_email`). UI: list with loading, empty and error states, paging.

- Receipts: https://docs.stripe.com/receipts
- Charge object (`receipt_url`): https://docs.stripe.com/api/charges/object

### 14. Security checklist

Server-side price, ownership check on every payment route, secret key server-only, raw-body signature
check, no logging of the full Stripe payload, rate limit "start payment" (BE-7), CSP that allows
`js.stripe.com` frames only on the checkout page, HTTPS in production, Stripe.js loaded from Stripe
(never self-hosted).

- Security at Stripe: https://docs.stripe.com/security/guide
- Stripe.js and CSP: https://docs.stripe.com/security/guide#content-security-policy
- Rate limiting (project): `docs/rate-limiting.md`

### 15. Testing (TEST-1/2/3, QUAL-1)

- Unit: payments service with the Stripe wrapper mocked (start, reuse, expiry, refund).
- Route: webhook route with a **signed test payload** (`stripe.webhooks.generateTestHeaderString`),
  duplicate delivery, bad signature, amount mismatch, out-of-order events.
- Component: checkout page states with `@stripe/react-stripe-js` mocked.
- Local end to end: run `pnpm stripe:listen` in its own terminal (it starts BOTH listeners: payment
  events to `/api/webhooks/stripe-payment` and thin events to `/api/webhooks/stripe-connect`). Check
  it works: a payment prints `--> payment_intent.succeeded` and then `<-- [200] POST …/stripe-payment`.
  A bare `stripe listen` (no `--forward-to`) only PRINTS events and forwards nothing, so the
  database never changes; this CLI version also refuses `--forward-to` without `--events`,
  `--all-snapshot` or `--all-thin`, and one listener forwards to ONE url. Both routes use the same
  `whsec_…` locally (the secret belongs to the CLI login); in production each Dashboard destination
  has its own. `stripe trigger payment_intent.succeeded` sends an intent with no payment id of ours,
  which the route answers 200 and ignores. Test cards `4242 4242 4242 4242` (success),
  `4000 0025 0000 3155` (3DS), `4000 0000 0000 9995` (insufficient funds).
- Playwright (TEST-2): the Payment Element is an iframe, so decide between driving it with the test
  card or creating the pending registration through the UI and delivering a signed webhook fixture.

- Testing: https://docs.stripe.com/testing
- Stripe CLI: https://docs.stripe.com/stripe-cli
- Test webhooks locally: https://docs.stripe.com/webhooks#test-webhook
- Trigger events: https://docs.stripe.com/stripe-cli/triggers

### 16. Deploy and operations (DEP-1, MON-\*)

Register the production webhook endpoint in the Stripe dashboard (separate `whsec_` from the CLI
one), set env vars on Vercel, restrict the endpoint to the events we handle, Sentry alerts on webhook
failures, a reconciliation job that compares `processing` and `pending` payments with Stripe.

- Webhook endpoints (dashboard): https://docs.stripe.com/webhooks#webhook-endpoints
- Go-live checklist (for reference only; no live mode in this project): https://docs.stripe.com/get-started/checklist/go-live

---

## Requirement map

| ID       | Topics                                  |
| -------- | --------------------------------------- |
| REG-5    | 1, 2, 3, 4, 5, 6, 9, 10                 |
| REG-6    | 7, 8, 12                                |
| REG-7    | 13                                      |
| REG-2    | 11 (paid cancel)                        |
| REG-3    | 2, 6 (status shows waiting for payment) |
| TEST-1/2 | 15                                      |

## Suggested build order

1. Topics 1 + 4 (keys, env, wrapper), 2 (schema), then 3 + 5 + 6 (start a payment, hold).
2. Topic 9 (webhook) before any UI, so we can prove confirmation with the Stripe CLI.
3. Topics 7 + 8 (payment page and return page), then 10.
4. Topics 11 + 13 (refund, history), then 12 (live push) if wanted.
5. Topic 15 throughout, topic 16 at deploy time.

## Open decisions (these are the QnA)

Tracked here so nothing is lost; each gets a written answer before we implement.

1. Cart: event ticket and paid sessions in one PaymentIntent, or separate?
2. Seat hold length, and release method (lazy count, cron, both).
3. Cancel and refund policy for paid tickets; who is refunded when an organizer cancels.
4. Stripe Customer per user (saved cards, receipts) or anonymous payments with `receipt_email`.
5. Registration status model: add `pending_payment` to the shared `registration_status` enum, or keep
   it on the payment row only? (The enum is also used by session bookings.)
6. INR and an Indian Stripe account: extra required fields (name, address, description)?
7. Return page: poll first or live SSE push.
8. Payment methods: cards only, or everything `automatic_payment_methods` offers (UPI, wallets).
