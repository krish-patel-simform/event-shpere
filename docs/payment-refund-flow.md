# Payment and refund: the order we build it in

Written 2026-11-24. This is the **flow and phase order** for the whole money side of EventSphere.
It does not repeat the details of the other two Stripe docs; it says what to build first, what each
phase needs, and when a phase is done.

- Topics to learn, with official links: [stripe-integration-topics.md](stripe-integration-topics.md)
- Tables, constraints and agreed decisions: [payments-schema.md](payments-schema.md)
- Requirement IDs: [requirements-catalog.md](requirements-catalog.md) (REG-2, 3, 5, 6, 7, 8)

Fixed decisions (already agreed, not repeated per phase): test mode only, also on the deployed app ·
no hosted Checkout page: **PaymentIntent + Payment Element + verified webhook** · **Connect
destination charges**, US platform account · money is integer paise, INR only · flat platform fee on
every payment, event tickets and session seats alike (changed 2026-11-27) · the organizer gets the full price · the
**webhook is the only thing that confirms money**.

---

## Start here (handoff for a new session, written 2026-11-27)

**Where we are (updated 2026-11-30, after Phase 7).** Phases 0 to 6 are built and unit-tested,
including paid SESSION seats with the same platform fee (Phase 5, migration `0016` applied), speakers'
complimentary tickets that take no seat (`ticket_kind`, migration `0017` applied), **cancel and refund
(Phase 7, migration `0018` applied; a user's seat refund was confirmed on Stripe test mode by the refund job on
2026-11-30)**, and the checkout screens are done (Slice 6a to 6e in the status table below). **Not yet seen on real
Stripe:** the `charge.refunded` webhook path and an organizer's full refund. The first two real test payments only
exposed that the local webhook listener forwarded nothing (a bare `stripe listen`). Quality gate at this point: typecheck clean, lint with only 3 old
warnings, 426 suites and about 6,620 tests passing (one `EventOverview` test can time out when the
whole suite runs at once and passes alone). Slices 0 to 6e are committed on `feature/payment-gateway`;
Phase 5 is NOT committed yet.

**Run it locally (two terminals, plus Docker or Neon already set up):**

1. `pnpm dev`
2. `pnpm stripe:listen`. It signs in with `STRIPE_SECRET_KEY` from `.env` (test keys only, a live
   key is refused), so it does NOT depend on the CLI's saved `stripe login` (that one expires and
   then every `stripe listen` fails with "403 Permission denied"; `stripe login` only matters for
   `stripe trigger` and other CLI commands). It starts two listeners: payments to
   `/api/webhooks/stripe-payment`, Connect thin events to `/api/webhooks/stripe-connect`. A working
   payment prints `<-- [200] POST …/stripe-payment`.
3. `.env` needs: `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`,
   `STRIPE_PAYMENT_WEBHOOK_SECRET`, `STRIPE_CONNECT_WEBHOOK_SECRET` (locally the same `whsec_…`, the
   CLI prints it) and `CRON_SECRET` (any 16+ random characters).
4. Needs an organizer with an **active US payout account**, an event with a price, and a platform
   fee row (₹50). Test cards: `4242 4242 4242 4242` pays, `4000 0000 0000 9995` insufficient funds,
   `4000 0025 0000 3155` asks for 3-D Secure.
5. **Two payments from before are stuck** (Stripe says succeeded, our rows say pending). Recover
   them with `curl -H "Authorization: Bearer <CRON_SECRET>" localhost:3000/api/cron/payments/expire-holds`
   (answers `settled: 2`), or by opening each payment's checkout page signed in as the payer.

**First things to do next:**

1. Run the whole chain once by hand and tick it off: Register and pay, checkout, card, "We received
   your payment", webhook, "You are registered", ticket in My tickets, seat count on the event page.
   Also try a declined card, the 3-D Secure card, closing the tab mid-payment, and letting a hold
   run out.
2. Commit (conventional commits, no co-author line), then PR into `develop`.
3. Then Phase 5 (session seats), Phase 7 (refunds), Phase 8 (My payments and receipts), Phase 9
   (the rest of the hardening), Phase 10 (E2E, deploy). See each phase below.

**What was learned the hard way (do not lose these):**

- A seat is a registration that counts: `registered`, or `pending_payment` whose payment is
  `pending` with `expires_at` in the future (`event-seats.repository.ts`, one definition shared by
  registering, the webhook and the public pages). Nothing in the database changes when a hold ends;
  every reader compares `expires_at` with the server's clock ("lazy expiry"). Never trust
  `status = pending` alone.
- The webhook, the buyer's "ask Stripe" sync and the daily sweep all use ONE function:
  `payment-settlement.service.ts` (`settleSucceeded`). A lost webhook cannot leave a paid buyer
  without a ticket any more. A second payment for a ticket that already exists, and a stray old
  intent, are refunded in full (keys `refund:<paymentId>:duplicate` and `refund:<intentId>:stray`).
- "Hold ended" is never shown while money may be on its way from the page (paying, or waiting for
  the webhook), and an ended payment is checked with Stripe once before saying "nothing charged".
- Stripe is never called inside a database transaction; a refund runs after the commit under an
  idempotency key. Nothing new was created under `src/db` since the schema work (no new tables).
- Public event pages are CDN-cached up to 90 s, so "seats left" is approximate; the click is exact
  (`409 EVENT_FULL`).

**Decisions still open (ask the user, do not assume):**

- Do late-payment, duplicate and stray refunds include the platform fee? (Built as: yes, in full.)
- A user who became a speaker after paying: their money is refunded as a duplicate today.
- At a ₹50 fee the platform nets about −$0.42 per ticket (Stripe keeps its processing fee on a
  refund). Raise the fee row, or accept the loss?
- The refund window and whether a user's cancellation refunds only the ticket price (agreed) are
  Phase 7 decisions; the design shows a 30-minute hold but the product holds 15 (the UI reads the
  server's `expiresAt`, `SEAT_HOLD_MINUTES` in `src/features/payments/constants.ts`).

**Known gaps (small, on purpose):** "Save a card for later" on checkout is a switched-off Static
row; the order summary shows the event title only (no date or venue); no "Book sessions" or "My
payments" link yet; a buyer with a payment pending who opens a session page still sees "Register
for the event first"; a refunded duplicate keeps `refunded_amount = 0` until Phase 7; the
design canvas is at the link in the memory note `ui-design-artifact`.

**Where the code is (the files to read first):**

- Server: `src/features/payments/server/` ·
  `payment-hold.service.ts` (the hold, 15 min, max 3 open) · `payment-checkout.service.ts`
  (status, intent, cancel, sync) · `payment-confirmation.ts` (the pure decision, read this first) ·
  `payment-settlement.service.ts` (applies it) · `payment-webhook.service.ts` ·
  `payment-hold-sweep.service.ts` (daily cron) · `event-seats.repository.ts` · `stripe-payment.gateway.ts`
  (the only file that calls Stripe for payments).
- Routes: `app/api/me/payments/[paymentId]/{,intent,cancel,sync}` · `app/api/webhooks/stripe-payment` ·
  `app/api/cron/payments/expire-holds` · `vercel.json` (daily at 03:00 UTC, Hobby limit).
- Client: `src/features/payments/components/` `PaymentCheckout.tsx` (loads everything, polls, asks
  Stripe) → `StripeCheckout.tsx` (Stripe.js) → `Checkout.tsx` (the screen and its phases) ·
  hooks `useGetMyPayment`, `useGetPaymentIntent`, `useSyncMyPayment`, `useReadPaymentReturn`.
- Registrations side: `EventRegistrationCard.tsx` (Register and pay, Payment pending, Complete
  payment) and `MyTicketCard.tsx`; the paid-ticket rules live in `registration-card-state.ts` and
  `my-ticket-state.ts`.
- Local webhook script: `scripts/stripe-listen.ts` (`pnpm stripe:listen`).

---

## The whole flow in one picture

```
 ORGANIZER SIDE (once)            USER SIDE (once, optional)         EVERY PURCHASE
 ─────────────────────            ──────────────────────────         ──────────────
 Phase 2A  Connect account        Phase 2B  Customer                 Phase 3  start payment
   account + onboarding link        created lazily, id on users        seat hold + PaymentIntent
   account.updated webhook        Phase 2C  SetupIntent (saved card)   Phase 4  webhook confirms
        │                              │                               Phase 5  session seats
        └──────────────┬───────────────┘                               Phase 6  hold expiry
                       ▼                                               Phase 7  cancel + refund
           Phase 3 needs BOTH:                                         Phase 8  history + receipts
           a transfers-enabled organizer account
           and a Customer for the buyer
```

Money path of one ticket (Phase 3 and 4), for example ₹1,500 ticket + ₹50 fee:

```
buyer card ──► platform account (US) ──► application_fee ₹50 stays with the platform
                       │
                       └── transfer ₹1,500 ──► organizer's connected account ──► organizer's bank
```

A refund walks the same road backwards (Phase 7): the transfer is reversed from the organizer, and
we decide whether the ₹50 fee goes back to the buyer.

---

## Phase overview

| Phase | Name                                   | Needs      | Done when                                                     | Requirement IDs       |
| ----- | -------------------------------------- | ---------- | ------------------------------------------------------------- | --------------------- |
| 0     | Stripe setup (dashboard, keys, CLI)    | nothing    | test keys in `.env`, CLI forwards a test event to localhost   | none (prerequisite)   |
| 1     | Code foundation (SDK, client, webhook) | 0          | signed test event is verified, logged once, duplicate ignored | REG-5 (base)          |
| 2A    | Connect account for the organizer      | 1          | organizer finishes onboarding, flags sync from Stripe         | REG-8, REG-5          |
| 2B    | Stripe Customer for the user           | 1          | one customer per user, never duplicated under a race          | REG-5                 |
| 2C    | SetupIntent: saved cards               | 2B         | user adds, lists, defaults and removes a card                 | REG-5 (saved card)    |
| 3     | Pay for an event ticket                | 2A, 2B     | PaymentIntent created from DB price, seat held, page pays     | REG-5, REG-3          |
| 4     | Webhook confirmation + return page     | 3          | ticket issued only after the verified webhook                 | REG-5, REG-6          |
| 5     | Pay for a session seat (same fee)      | 3, 4       | same flow, `session_seat`, same platform fee                  | REG-5, REG-3          |
| 6     | Seat hold expiry and late payments     | 3, 4       | unpaid holds release; a late payment is refunded or seated    | REG-5, REG-3          |
| 7     | Cancel and refund                      | 4          | user cancel, event cancel and failed-seat refunds work        | REG-2                 |
| 8     | Transaction history and receipts       | 4, 7       | user, organizer and admin see payments and refunds            | REG-7                 |
| 9     | Hardening, disputes, reconciliation    | all        | failures reported, nothing stuck in `pending`                 | MON-\*, BE-7, BE-8    |
| 10    | Tests, deploy, documentation           | throughout | green CI, deployed webhook works, docs and API collection     | TEST-\*, DEP-1, DEL-1 |

Phases 2A, 2B and 2C do not depend on each other except 2C on 2B, so they can be built in any order
after Phase 1. Phase 3 is the first one that needs all of them.

---

## Phase 0: Stripe setup (no code)

**Goal:** a Stripe test account that can do everything the later phases call.

1. Test account (you have it, country US). Stay in **test mode** (the toggle in the dashboard).
2. **Enable Connect** and finish the platform profile (Settings → Connect). Choose the account type
   for organizers: **Express** is the usual choice (Stripe hosts onboarding and the dashboard, we only
   create the account and send the link). _Decide and write it down; changing later means new
   accounts._
3. **API keys:** publishable `pk_test_…` (browser) and secret `sk_test_…` (server only).
4. **Payment methods** (Settings → Payment methods): cards only for now (open decision 8 in the topics
   doc), so the Payment Element does not offer methods we have not tested.
5. **Stripe CLI** installed and logged in (`stripe login`); `pnpm stripe:listen` starts the local
   listeners (payments and Connect) and prints the local `whsec_…`.
6. **Check INR with Connect** (the one real risk): confirm that an INR charge on the US platform
   works with a connected account in the country you plan to use for organizers in test mode. Create
   one test connected account by hand in the dashboard, make one test charge, read what Stripe says
   about currency, `on_behalf_of` and payout currency. The answer settles open decision 6 ("connected
   account country").
7. Two webhook endpoints will exist: the **CLI one** (local, changes per session) and one **dashboard
   endpoint** for the deployed URL (created in Phase 10). Each has its own `whsec_`.

**Output:** the three secrets plus a note of the account type and the connected-account country, kept
in this file under "Decisions made in Phase 0" (below).

**Pitfalls:** a secret key in a `NEXT_PUBLIC_*` variable · mixing the CLI `whsec_` with the deployed one
· forgetting that every connected account made in test mode is test only.

---

## Phase 1: Code foundation

**Goal:** everything later phases stand on, with no payment feature yet.

- Install `stripe` (server) and `@stripe/stripe-js`, `@stripe/react-stripe-js` (client).
- `src/core/config/env.ts`: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`,
  `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, validated with Zod; the secret ones are server only.
- `src/features/payments/server/stripe-client.ts` (`import "server-only"`): the **only** file that
  imports `stripe`, pinned API version, typed wrapper methods added phase by phase, errors mapped to
  our domain errors and reported to Sentry **without** card or personal data. This is also the one
  place tests mock.
- `POST /api/webhooks/stripe-payment`: read the raw body, verify `Stripe-Signature`, 400 on a bad signature.
  Insert the Stripe `event.id` into `stripe_webhook_events` first (conflict means "already handled",
  answer 200 and stop), then dispatch by `event.type` to small handler functions (empty at this
  point), answer 2xx fast. Not wrapped by the normal auth policy: the signature is the auth.
- `pnpm stripe:listen` script and a note in the setup docs.

**Done when:** `stripe trigger payment_intent.succeeded` reaches the route, is verified, stored once,
and a second delivery of the same event does nothing; a request with a wrong signature gets 400.
Tests: signed fixture (`generateTestHeaderString`), bad signature, duplicate.

---

## Phase 2: Your starting flow

Three parts, in the order you described. **2A** is the organizer being able to receive money, **2B**
and **2C** are the buyer being able to pay and to save a card.

### 2A. Stripe Connect account for the organizer

**Goal:** an approved organizer connects a Stripe account; we keep its state in
`organizer_payout_accounts`.

1. Organizer opens "Payout account" and clicks **Connect with Stripe**.
2. Server (service, ownership check: the organizer's own profile only): if the profile has no
   account, `accounts.create` (type from Phase 0, `metadata.organizerId`) and insert the row with the
   Stripe account id, **race-safe** (unique `organizer_id`, idempotency key = organizer id).
3. Server creates an **Account Link** (`accountLinks.create`, type `account_onboarding`,
   `return_url` and `refresh_url` on our site) and returns its URL; the browser goes to Stripe.
4. Organizer comes back to our `return_url`. **Do not trust the return**: call `accounts.retrieve`
   (or wait for the webhook) and update the three flags. A `refresh_url` visit means the link
   expired: make a new link.
5. Webhook `account.updated` updates `details_submitted`, `transfers_enabled`, `payouts_enabled`,
   `disabled_reason`. This is the source of truth for the admin page.
6. Rules that use the flags: an organizer can publish a **paid** event only when `transfers_enabled`
   is true; start-payment (Phase 3) refuses an event whose organizer lost it.

**APIs to add:** `GET/POST /api/organizer/payout-account` (status, start or resume onboarding),
`GET /api/admin/payout-accounts` (replaces the sample data on the page already built, permission
`PAYMENT_VIEW_ALL`). **UI:** organizer payout page (boards `OrgPayoutAccount`, `OrgPayoutStates`
in the design), then switch `AdminPayoutAccounts` from sample data to the hook and remove the Static
badge. **Tables:** `organizer_payout_accounts` only, no migration expected.

**Pitfalls:** storing the full account id in a response meant for the browser (admin sees it masked) ·
creating two accounts for one organizer on a double click · treating the return page as "verified" ·
not handling `account.application.deauthorized` (organizer disconnects: set flags false).

**Done when:** an organizer goes from "Not started" to "Active" with a Stripe test account, the admin
page shows it, and a paid event cannot be published before that.

### 2B. Stripe Customer for the user

**Goal:** every buyer has one Stripe Customer, made only when it is first needed.

- One function, `getOrCreateStripeCustomer(userId)` in the payments service: read
  `users.stripe_customer_id`; if null, `customers.create` (email, name, `metadata.userId`, idempotency
  key = user id), then save it with `UPDATE users SET stripe_customer_id = $1 WHERE id = $2 AND
stripe_customer_id IS NULL`. If the update touched no row, another request won the race: re-read
  and use that id (the duplicate Stripe customer is harmless but avoid creating it with the
  idempotency key).
- "First needed" is the first of: opening "Payment methods" to add a card (2C), or starting a paid
  registration (Phase 3). Free registrations never create a customer.
- The id never appears in any DTO or response.

**Done when:** two parallel calls for the same user end with one customer id stored. Test it.

### 2C. SetupIntent: saved cards

**Goal:** the user adds a card once, without paying, and can pick it later at checkout.

1. User opens **Profile → Payment methods** and clicks "Add a card".
2. Server: `getOrCreateStripeCustomer`, then `setupIntents.create({ customer, usage:
"on_session", automatic_payment_methods: { enabled: true } })` (cards only per Phase 0). Return only
   the `client_secret`.
3. Browser: `<Elements>` with that secret, `<PaymentElement />`, `stripe.confirmSetup({ elements,
confirmParams: { return_url } })`. Card data goes to Stripe's iframe, never to us.
4. Stripe attaches the payment method to the customer. Webhook `setup_intent.succeeded` (optional
   log) and the UI refetches the list.
5. **List:** `GET /api/me/payment-methods` calls `paymentMethods.list({ customer, type: "card" })` and
   returns brand, last4, expiry only. **Remove:** `DELETE /api/me/payment-methods/:id`
   (`paymentMethods.detach`), after checking that the method belongs to **this user's customer**
   (never trust the id from the client). **Default:** keep it simple, store the choice on the Stripe
   customer (`invoice_settings.default_payment_method`) or pick the newest; decide below.
6. At checkout (Phase 3) the user can choose a saved card or enter a new one.

**No new table by default:** we read cards from Stripe each time (brand, last4 and expiry are not
secret). If it turns out too slow or we want offline lists, add `saved_payment_methods` later with a
migration.

**Alternative to know about:** the Payment Element can also save a card **during** a payment
(`setup_future_usage` on the PaymentIntent, or a Customer Session). We still build the SetupIntent
page because you want cards saved without buying, but the checkout can offer a "Save this card"
checkbox using that option in Phase 3.

**Pitfalls:** attaching a card to someone else's customer (ownership check) · showing the full card
number anywhere (we never have it) · Indian cards and saved cards for **off-session** (repeat,
unattended) charges need extra authentication rules; we only charge **on-session** (the user is
present), so this does not bite us, but do not promise one-click off-session billing.

**Done when:** a user adds `4242…`, sees it listed as Visa ·· 4242, removes it, and cannot touch another
user's card (test with two users).

**Decisions for 2C (answered, built 2026-11-26):**

- **Default card:** none. There is no default card feature; the buyer picks a card at checkout.
- **Maximum saved cards:** 5 (`MAX_SAVED_CARDS`, enforced by the server: 409 `CARD_LIMIT_REACHED`).
- **Where:** its own page `/saved-cards` ("Saved cards" in the sidebar), not under Profile.
- **Payment Element, not split card fields,** restyled with the Appearance API; cards only, no Link,
  no wallets.
- **Same card saved twice:** caught by the Stripe fingerprint in `POST …/setup/complete` (new copy
  removed with 409 `CARD_ALREADY_SAVED`; a renewed card replaces the old one).
- **Who:** `PAYMENT_CHECKOUT`, held only by `user` and `speaker`.

**Differences from the plan above:** the "Default" part of the done-when is dropped; `usage` is
`on_session` with `allowed_payment_method_types: ["card"]` (instead of
`automatic_payment_methods`); a follow-up call `POST /api/me/payment-methods/setup/complete` was added
to catch duplicates; the optional `setup_intent.succeeded` webhook is still to do.

---

## Phase 3: Pay for an event ticket

**Goal:** a user starts a paid registration and gets to a working payment form.

Server (`startPayment`, one service method, rate limited, owner only):

1. Load the event; refuse if not published, in the past, sold out, already registered, or the
   organizer's `transfers_enabled` is false (409 with a code).
2. Price from the database (`priceFor`). A speaker of **this** event is complimentary and never
   reaches Stripe (existing rule). The client never sends an amount.
3. **Transaction:** seat check with the existing lock, registration in `pending_payment`, hold
   expiry time, `payments` row (`pending`, kind `event_ticket`, `item_amount`, the fee in force at
   this moment with its `platform_fee_setting_id`). One pending payment per registration is enforced
   by the partial unique index.
4. **Outside the transaction:** `getOrCreateStripeCustomer`, then `paymentIntents.create` with
   `amount = item + fee`, `currency: "inr"`, `customer`, `application_fee_amount = fee`,
   `transfer_data.destination = organizer's account`, `on_behalf_of` (as settled in Phase 0),
   `metadata` (registrationId, paymentId, userId, eventId), idempotency key = payment id. Save
   `stripe_payment_intent_id`, return `client_secret`.
5. If the user comes back with an open hold, **reuse** the same PaymentIntent instead of creating a
   second one (and if the fee changed meanwhile, the hold keeps the fee it started with).

Browser: our page `/events/[slug]/checkout`: summary (ticket, fee line, total), saved cards from 2C or
a new card, Payment Element, pay button → `confirmPayment` with `return_url`. States: loading, ready,
submitting, card error with retry, 3-D Secure redirect, hold expired, already paid, network lost.

**Done when:** with test card `4242…` the page reaches the return URL, and the `payments` row exists
with the right split. (The registration only becomes `registered` in Phase 4.)

---

## Phase 4: Webhook confirmation and return page

**Goal:** the ticket is issued by the verified webhook, and the user sees it.

- Handlers (Phase 1 skeleton): `payment_intent.succeeded`, `payment_intent.payment_failed`,
  `payment_intent.canceled`.
- `succeeded`, in **one transaction** together with the `stripe_webhook_events` insert: check
  `amount_received` equals `total_amount` (mismatch → do not confirm, report to Sentry), move the
  payment `pending → succeeded`, set `paid_at`, move the registration `pending_payment → registered`,
  create the notification/email. Guard the transitions (never move a paid payment backwards), and
  handle out-of-order events (a late `payment_failed` after `succeeded` is ignored).
- `payment_failed`: keep the hold, store the failure code for the message; the user retries on the
  same intent.
- **Return page** `/events/[slug]/checkout/return`: reads **our database** for the payment (owner
  only). If still `pending`, show "Confirming your payment…" and poll for a few seconds, then a
  calm "we will email you" message. Never mark anything paid from the URL. SSE push instead of polling
  is a later option (open decision 7).

**Done when:** `stripe listen` + test card ends with the registration `registered`; replaying the same
event changes nothing; the 3-D Secure test card (`4000 0025 0000 3155`) works; declined and
insufficient-funds cards show their message and allow a retry.

---

## Phase 5: Pay for a session seat

Same code path as Phase 3 and 4 with kind `session_seat`, and **the same platform fee as a ticket**
(decided 2026-11-27: the fee row in force is copied into every payment; migration `0016` removed the
"no fee on a session seat" checks). The amount comes from `sessions.price`; the payment points at the
session's registration row instead of the event's. A user who registered for the event and wants a
paid session makes a second, separate payment (one payment per item, decided; no cart).

**Built 2026-11-27 (unit-tested, NOT run on real Stripe):**

- `registrationService.bookSession`: a paid session HOLDS the seat (`pending_payment` + a pending
  payment, 15 minutes) and answers it with its `payment`; the page goes to the same checkout page.
  Asking again returns the same hold. Replaces `PAYMENT_NOT_AVAILABLE_YET`.
- **A speaker of the event** (speaker, moderator or host of any session of it) books any other paid
  session of that event for nothing: no hold, no payment. A speaker of THAT session still cannot book
  (`SPEAKER_CANNOT_BOOK`).
- One hold function (`payment-hold.service.ts`) serves both kinds, and the 3-open-holds cap counts
  both together. Seat counts (`countSessionSeatsTaken`, the public session page, the speaker's
  sessions) include held seats through one shared definition, `src/db/seat-holds.ts`.
- Settlement (`payment-settlement.service.ts`) loads a "target" for either kind, so the webhook, the
  "ask Stripe" sync and the sweep apply the same rules. A seat payment is refunded in full (no seat) when
  the hall is full, the session was cancelled or has started, or the buyer cancelled their event ticket.
- `GET /api/events/:id/registrations/me` also lists `pendingSessionBookings` (seats being paid for), so
  the session page can say "Payment pending" and send the buyer back to the checkout.
- The checkout screens show the session (title, then the event), "Session seat", "Your seat is booked".
- **Cancelling:** a held seat is cancelled from the payment side (409 `PAYMENT_PENDING` otherwise); a
  PAID seat cannot be cancelled until Phase 7 (409 `PAID_CANCELLATION_NOT_AVAILABLE_YET`), and
  neither can an event ticket while the user holds a paid session seat. A ticket cancel still ends the
  seats that are free or only held.

**Done when:** a paid session is booked end to end with the fee line, and the seat count is right.
Left: run it once on real Stripe (the manual run), then Phase 7 for refunds of seats.

---

## Phase 6: Seat hold expiry and late payments

**Goal:** a seat never stays held forever, and money never lands on a seat that is gone.

- Seat counts include **unexpired** `pending_payment` rows (today they do not; fix this in
  Phase 3 at the latest, or two people can pay for the last seat).
- A Vercel Cron sweep (existing cron pattern) finds expired holds: cancel the PaymentIntent
  (`paymentIntents.cancel`), mark the payment `cancelled`, the registration `cancelled`, free the seat.
  Lazy release (just ignore expired holds when counting) covers the gap between sweeps.
- **Late payment:** webhook `succeeded` for a hold already released → if the seat is still free,
  take it again and confirm; otherwise **refund automatically** and tell the user. This is the edge
  case that needs the most tests.
- Hold length: open decision 2 (suggest 15 minutes; Payment Element sessions are short).

**Done when:** an abandoned checkout frees the seat after the hold, and the late-payment test (pay
after expiry, seat taken by someone else) ends in a refund, not a double booking.

---

## Phase 7: Cancel and refund

**Built 2026-11-27 (unit-tested); migration `0018` applied. First real Stripe check 2026-11-30:** a user's cancel
of a paid session seat was refunded and the job confirmed it (the local `stripe listen` had closed, so the
`charge.refunded` webhook did not arrive; until the webhook or the job confirms, the refund row stays `pending`
and the payment stays `succeeded`, which is by design). **Not seen on real Stripe yet:** the `charge.refunded`
webhook path, an organizer's full refund (price and fee), and `refund.failed`.

- **New table `refunds`** (one row per refund, pointing to its payment) and a new payment status
  **`partially_refunded`** (see [payments-schema.md](payments-schema.md)). The payment keeps `refunded_amount`
  (running total) and `status`; the refund row says how much, why and where it stands.
- **User cancels a paid ticket or seat** (`registrationService.cancelMyRegistration` /
  `cancelSessionBooking`): in the cancel's transaction a `pending` refund of the **price only** is inserted for the
  ticket and for every paid session seat cancelled with it (the platform fee stays); after the commit it is sent to
  Stripe. The old 409 `PAID_CANCELLATION_NOT_AVAILABLE_YET` is gone. Still refused: a held seat (cancel it from the
  checkout), after registration closes, and after check-in.
- **Organizer cancels an event or session** (`eventService.cancelEvent`, `sessionService.cancelSession`): the
  repository runs a hook inside the cancel's transaction that inserts a `pending` refund of the **whole total** for
  every succeeded payment of the event (tickets and seats) or the session (seats). The first 10 are sent right
  after the commit; the job sends the rest. The organizer can cancel only before the event (or session) has started
  (409 `EVENT_STARTED` / `SESSION_STARTED`) and only while the event's registration is open, the same window as a user
  cancelling (409 `CANCELLATION_CLOSED`; no closing time means the event start). An unscheduled session has no start
  and can still be cancelled.
- **The job** `GET /api/cron/payments/process-refunds` (secret-protected like `expire-holds`, daily at 04:00 UTC in
  `vercel.json`; on the free Vercel plan call it by hand when in a hurry) sends pending refunds a batch of 25 at a
  time and asks Stripe about the ones already sent, which confirms a refund whose webhook was lost.
- **Confirmation** is only the verified webhook `charge.refunded` (total refunded so far, so it also records the
  no-seat and duplicate refunds the settlement makes) or the job's own read of the refund. `refund.failed` marks the
  row `failed` for an admin. A Stripe 4xx on the refund call (already refunded, the organizer's balance cannot cover
  the reversal) marks the row `failed` straight away; any other error leaves it `pending` for the next run.
- **Never** marked refunded from the answer of the create call, and Stripe is **never** called inside a transaction.
- **Screens:** a paid ticket now has Cancel (its dialog says the price comes back and the fee does not), a
  cancelled ticket or seat shows "Refund of ₹X is on its way" / "₹X was refunded", and the checkout page has a
  "Part of your payment was refunded" result.
- `pnpm stripe:listen` now forwards `charge.refunded` and `refund.failed`.

**Left for later:** try the webhook path and the organizer's full refund on real Stripe; a held seat is not released when the organizer cancels (a late
payment is refunded by the settlement, the sweep ends the hold); an organizer cancelling while a user's own refund
is still pending keeps the user's price-only amount; the refund of a payment the organizer cancelled shows
"failed" rows only in the database until Phase 8's admin list; notifying attendees is the notifications module.

**Goal (original):** money goes back correctly in every case. **Policy first** (open decision 3), because it
changes the code.

Cases:

| Case                                         | What happens                                                                |
| -------------------------------------------- | --------------------------------------------------------------------------- |
| User cancels an **unpaid** hold              | cancel the PaymentIntent, release the seat. No refund                       |
| User cancels a **paid** ticket (allowed)     | refund, registration `cancelled`, seat freed, in one transaction            |
| Organizer or admin cancels an event/session  | bulk refund of every paid registration (background job, batched, resumable) |
| Payment succeeded but seat is gone (Phase 6) | automatic full refund                                                       |
| Partial refund (organizer goodwill)          | optional, `refunded_amount` < total, status stays `succeeded`               |

**Refund policy (decided 2026-11-26), example ticket ₹1,500 + fee ₹50 = ₹1,550:**

| Who cancels                   | Buyer gets back            | Organizer       | Platform keeps | Payment after it                                            |
| ----------------------------- | -------------------------- | --------------- | -------------- | ----------------------------------------------------------- |
| **Organizer** (event/session) | ₹1,550: ticket **and** fee | ₹1,500 reversed | nothing        | `refunded` (`refunded_amount` = total)                      |
| **The registered user**       | ₹1,500: the ticket only    | ₹1,500 reversed | the ₹50 fee    | stays `succeeded`, `refunded_amount` = `item_amount` ₹1,500 |
| Payment arrived, seat is gone | to confirm in Slice 4      |                 |                | the user did nothing wrong, so probably ₹1,550              |

A paid **session seat** carries the same fee (changed 2026-11-27), so the same table applies to it: the
organizer's cancel returns price and fee, the user's cancel returns the price only. After a user cancel
the screens must read "refunded" from `refunded_amount >= item_amount`, because the status stays
`succeeded` (the schema only allows `refunded` for a full refund; this was foreseen in
[payments-schema.md](payments-schema.md)).

How a refund is made with destination charges (**both calls below were run in Stripe test mode on
2026-11-26 and the ledgers read back; both are ONE call, in `stripe-payment.gateway.ts`**):

- **Organizer cancels = full refund:** `refunds.create({ payment_intent, reverse_transfer: true,
refund_application_fee: true, metadata }, { idempotencyKey })` (`refundFullPayment`). Result for a
  ₹1,550 charge ($16.77): buyer gets $16.77 back, the organizer ends at exactly $0.00, the platform
  fee ($0.54) is refunded too.
- **User cancels = ticket only:** `refunds.create({ payment_intent, amount: item_amount,
reverse_transfer: true, metadata }, { idempotencyKey })` with **no** `refund_application_fee`
  (`refundTicketOnly`). Result for a ₹1,500 refund: buyer gets ₹1,500 ($16.23) back, the organizer
  ends at exactly $0.00, the platform keeps its $0.54 fee.
- **Why one call is exact (a correction):** I first read Stripe's docs as "a partial refund
  reverses only a proportional share, so the organizer keeps part". That is true, but in this API
  version the transfer to the organizer is the **whole charge** ($16.77) and the platform fee is
  collected back from the organizer as a separate `application_fee` ($0.54). Reversing 96.77% of
  $16.77 is $16.23, which is exactly what the organizer netted ($16.77 − $0.54). The proportional
  rule and your policy agree. This holds while the fee is part of `amount` and `application_fee_amount`
  is used; repeat the test (a ₹1,550 test charge with a ₹50 fee, then the refund, then read the
  platform and organizer balance lines) if the charge structure or the Stripe API version changes.
- A reversal can fail when the organizer's balance is short; the platform carries that loss (it is
  the `losses_collector`), so report it to Sentry and show it to the admin.
- **Stripe's own processing fee is not returned on any refund.** Seen in the test: the $16.77 charge
  cost $0.96 in Stripe fees, so even a normal paid ticket nets the platform $0.54 − $0.96 = **−$0.42**,
  and an organizer-cancel refund costs it the full $0.96. The ₹50 fee does not cover Stripe's cost:
  raise the fee row, or accept the loss in the POC.
- Webhook `charge.refunded` (and `refund.updated`/`refund.failed`) is the confirmation: update
  `refunded_amount` and, when fully refunded, status `refunded`. The schema checks keep
  `refunded_amount ≤ total_amount` and status consistent.
- Refund **after** the connected account is empty or closed can fail: report to Sentry, mark the refund
  `failed`, show it to the admin.

**Pitfalls:** refunding twice (idempotency key = payment id + refund reason/sequence) · marking
`refunded` from the API response instead of the webhook · bulk refund timing out in one request ·
forgetting the notification to the attendee.

**Done when:** each row of the table above has a test, including a duplicate `charge.refunded`
delivery and a failed refund.

**Decided:** the fee is returned only when the organizer (or we) cancel, never when the user cancels
(table above). **Still to decide before building:** refund window (until when can a user cancel) ·
the fee on a payment that arrived after the seat was gone · who may refund partially (organizer, admin, both) · user paid then became a speaker of that event
(refund the ticket or keep it).

---

## Phase 8: Transaction history and receipts (REG-7)

- `GET /api/me/transactions` (own payments and refunds: event, amount, status, date, receipt link),
  paged, DTOs only: **no Stripe ids**, no raw objects. Receipt link = the charge's `receipt_url`, or
  Stripe emails the receipt when `receipt_email` is set.
- Organizer: `GET /api/organizer/payments` (their events only; ticket amount, fee line, refunds), for
  the dashboard revenue widgets (analytics module).
- Admin: `GET /api/admin/payments` with `PAYMENT_VIEW_ALL` (filter by status, event, date).
- UI for each with loading, empty and error states.

**Done when:** each role sees only what it should (ownership tests: a user never sees another user's
payment) and a refunded ticket shows as refunded with the amount.

**Built 2026-12-01, the buyer's side (user and speaker), its own feature `src/features/payment-history`
(permission `PAYMENT_VIEW_OWN`; unit-tested, NOT yet tried in a browser or against the database):**

- `GET /api/me/payment-history`: one page of the buyer's payments and refunds from OUR tables (never
  Stripe). Each payment is a line and each refund is its own line, merged with Drizzle `unionAll` used as
  a subquery, so the filters (search, activity, status, item, period, custom range), the order and the
  page are applied in SQL. `meta` carries the total, the last-12-months figures and the payments still
  waiting to be paid. A paid payment, or one a declined card ended (a failure reason), is listed;
  an abandoned one is not.
- `GET /api/me/receipts/[id]`: one receipt. **The receipt number is the payment's or the refund's own id**
  (no new column, no migration). The card (brand and last four digits only) is read from the payment's
  PaymentIntent when the receipt is opened, by its own gateway `stripe-receipt.gateway.ts`; if Stripe
  cannot be asked the receipt is shown without the card line. The list never shows a card.
- Someone else's id, an unknown id, a payment that never succeeded and a refund still on its way are the
  same 404. No Stripe id leaves any response (route tests scan the JSON).
- Screens `/payment-history` and `/payment-history/[id]`: the card is shown like Saved cards (brand mark and
  masked number, reused from `payments`). Print only: no PDF download, no "expected by" date.
- **Receipt boards** (design boards `ReceiptView`, `ReceiptViewPartial`, `ReceiptViewRefundPending`,
  `ReceiptViewRefunded`, `ReceiptRefund`): a payment's receipt lists its refunds inside the table (partial or
  full, Succeeded or Processing, date, card, refund number, "includes the platform fee", a link to the
  refund's own receipt), then **Net paid** and a note. A refund receipt sets the refund against the payment
  (Item / Paid / Refunded, and "Not refunded"). Left out on purpose: the Stripe reference lines, the event date
  and Download PDF.
- Not built: organizer Earnings and admin Platform revenue (UI designs exist), a PDF receipt.

---

## Phase 9: Hardening

- Disputes: `charge.dispute.created` and `charge.dispute.closed` recorded, admin told (no automated
  evidence flow in a POC).
- **Reconciliation job:** a cron that finds `pending` payments older than the hold and `processing`
  ones, retrieves the PaymentIntent from Stripe and fixes drift; also finds Stripe events we missed.
- Sentry on every webhook failure and every amount mismatch, request ids, no PII.
- Rate limits on start-payment, add-card and refund routes (BE-7).
- CSP allowing `js.stripe.com` frames on the checkout and payment-methods pages only.
- Card-testing protection: limit failed attempts per user and per IP.

---

## Phase 10: Tests, deploy, documentation

- **Unit:** payments service with the Stripe wrapper mocked (start, reuse, expiry, late payment,
  refund cases, fee snapshot).
- **Route:** webhook with signed fixtures (duplicate, bad signature, amount mismatch, out of order),
  ownership on every payment route.
- **Component:** checkout, payment methods and payout pages with `@stripe/react-stripe-js` mocked.
- **Integration:** repositories against a real Postgres (this is still open for the whole project).
- **E2E (TEST-2):** the Payment Element is an iframe; either drive it with the test card or create
  the pending payment through the UI and deliver a signed webhook fixture. Decide when we get there.
- **Deploy:** env vars on Vercel (test keys), create the **dashboard webhook endpoint** for the
  deployed URL listing only the events we handle, copy its `whsec_`, run one real test payment on the
  deployed app.
- **Docs:** API collection entries for all new routes, update the catalog statuses, replace the stale
  "Stripe Checkout" bullet in [remaining-work.md](remaining-work.md), fill the
  [payment status table](#status-tracking) below.

---

## Rules that hold in every phase

1. **The webhook confirms money, nothing else does** (not the redirect, not the browser, not the API
   response that created the object).
2. **Amounts come from our database**, in paise; the client never sends one.
3. Every Stripe **write** has an **idempotency key** built from our own ids.
4. Every state change is **guarded** (`WHERE status = 'pending'`) and in a transaction together with
   its webhook-event row.
5. Every Stripe id belongs to **one owner**: check it against the signed-in user (or organizer) before
   using a client-supplied id.
6. Only `stripe-client.ts` imports `stripe`; no Stripe object leaves the payments server code; DTOs
   only.
7. Secret key and `whsec_` never reach the browser; no full Stripe payload in logs.
8. Each new route follows the usual `route()` policy, Zod on request and response, a permission, and
   tests (CLAUDE.md non-negotiables).

---

## What exists today

This table was last brought up to date on 2026-11-27 (see "Start here" above for the whole picture).

| Piece                                                          | State                                                    |
| -------------------------------------------------------------- | -------------------------------------------------------- |
| Payment schema (tables, enums, migrations 0011 to 0015)        | Done, applied on Neon                                    |
| Platform fee: GET/POST/DELETE API and admin page               | Done, not yet tried by hand against Neon                 |
| Payout accounts (Connect onboarding, sync, webhook, pages)     | Done and tested; replace flow not seen on real Stripe    |
| `stripe` package, env vars, client, gateway, webhook routes    | Done                                                     |
| Customer and saved cards (2B, 2C): API, page, tests            | Done, not tried in a browser                             |
| Phase 3 to 4: hold, intent, webhook, checkout page, return     | Done and unit-tested, **not run on real Stripe yet**     |
| Phase 6: hold expiry, daily sweep (also settles lost payments) | Done and unit-tested                                     |
| "Ask Stripe" sync, duplicate and stray refunds, delivery logs  | Done and unit-tested                                     |
| Phase 5 (session seats, same fee), migration `0016`            | Built and unit-tested; `0016` applied; not on Stripe     |
| Speakers take no seat (`ticket_kind`), migration `0017`        | Built and unit-tested; `0017` applied                    |
| Phase 7 (cancel and refund), migration `0018`                  | Built; `0018` applied; user seat refund confirmed by job |
| Phase 8 (history), 9, 10                                       | Not started (9 partly covered by the sync and the sweep) |

## Status tracking

Update this table as phases are verified (same habit as the requirements catalog).

| Phase | Status      | Note                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | Done        | 2026-11-26. Decisions filled in above (US test accounts, INR charges, no `on_behalf_of`); refund calls proven on Stripe test mode                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 1     | Done        | 2026-11-26. Gateway `stripe-payment.gateway.ts`, payment repository, transaction-aware event log. Payment webhook secret not set yet                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 2A    | Done        | Built earlier as Part A in stripe-integration-topics.md ("Connect payout accounts")                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 2B    | Done        | 2026-11-26. `stripeCustomerService`, `POST /api/me/stripe-customer`, race tested. Details in stripe-integration-topics.md "Part A2"                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 2C    | Done        | 2026-11-26. List, add, remove, same-card check, `/saved-cards` page, 3-D Secure return. Not tried against real Stripe yet                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 3     | Server done | 2026-11-26. Seat hold in `register`, `POST /api/me/payments/:id/intent`, `GET`, `POST …/cancel`. Checkout UI: 6a done (below)                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 4     | Server done | 2026-11-26. `POST /api/webhooks/stripe-payment` confirms, refunds a late payment with no seat. Return page still to do (Slice 6)                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 5     | Built       | 2026-11-27. Session seats: the same flow and the SAME platform fee, event speakers book free, held seats counted everywhere, migration `0016` (applied). Unit-tested, not run on real Stripe. Details in "Phase 5" above                                                                                                                                                                                                                                                                                                                                                                                   |
| 6     | Server done | 2026-11-26. Lazy release, `GET /api/cron/payments/expire-holds` (daily on Hobby), late-payment refund. Not tried on real Stripe yet                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 6a    | Done        | 2026-11-27. Checkout screens: countdown, card picker, summary, every state                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 6b    | Done        | 2026-11-27. `/events/[slug]/checkout/[paymentId]` wired: API, Stripe.js, webhook polling, 3-D Secure return. Not tried on real Stripe                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 6c    | Done        | 2026-11-27. Register goes to checkout; "Payment pending" + "Complete payment" on the event card and My tickets. Session seats still say `PAYMENT_NOT_AVAILABLE_YET` (phase 5)                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 6e    | Done        | 2026-11-27. A lost webhook can no longer leave a paid buyer without a ticket: shared `settleSucceeded` (webhook + sync + daily sweep), `POST /api/me/payments/:id/sync` ("ask Stripe", auto after 30 s and on "Check again", and once when an ended payment is opened), the sweep SETTLES a succeeded intent instead of skipping it, "hold ended" never replaces a payment in flight. Duplicate payments (a second payment for a ticket that exists, or a stray old intent) are refunded in full. Webhook deliveries are logged; webhook paths are exempt from the global rate limit; `pnpm stripe:listen` |
| 6d    | Done        | 2026-11-27. Public event pages count held seats: `seatsLeft` excludes them, `seatsHeld` says how many; "All seats taken or held" instead of "Sold out"; same hold rule as registering (`event-seats.repository.ts`). Public pages are CDN-cached up to 90 s, so the number is approximate; the click is exact (`EVENT_FULL`)                                                                                                                                                                                                                                                                               |
| 7     | Built       | 2026-11-27 built, 2026-11-30 first real run. Cancel and refund: `refunds` table, `partially_refunded`, user cancel returns the price only, organizer cancel returns the total (only before the start and while registration is open), job `process-refunds`, webhooks `charge.refunded` and `refund.failed`. Migration `0018` applied. A user's seat refund was confirmed by the job on Stripe test mode. Still to try: the webhook path, the organizer's full refund, `refund.failed`                                                                                                                     |
| 8     | Not started |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 9     | Not started |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 10    | Not started |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

## Decisions made in Phase 0

Filled 2026-11-26, after a manual destination charge in Stripe test mode.

| Question                    | Decision                                                                                                                                                                                                                                                                                    |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Connected account type      | Accounts v2, recipient configuration only, Express dashboard (see "Part A" in [stripe-integration-topics.md](stripe-integration-topics.md))                                                                                                                                                 |
| Connected account country   | **US for every organizer** (`identity.country: "us"` in `stripe-connect.gateway.ts`). Creating an account with country `in` was tried and Stripe refused it: a US platform cannot create India accounts, and Stripe India is invite-only. In test mode an organizer uses Stripe's test data |
| `on_behalf_of`              | **Not used.** Cross-border payouts do not support it, and the platform and organizer accounts are in the same country                                                                                                                                                                       |
| Charge type                 | Destination charge: `currency: "inr"`, `application_fee_amount`, `transfer_data.destination`                                                                                                                                                                                                |
| INR charge on a US platform | **Works.** Test charge of ₹1,550 (ticket ₹1,500 + fee ₹50): the platform dashboard showed $16.77, the organizer's $16.23, the difference of $0.54 is the ₹50 fee                                                                                                                            |
| Payment methods             | Cards only (`payment_method_types: ["card"]`)                                                                                                                                                                                                                                               |
| What stays INR              | Prices, fee, `payments` rows, refunds, the PaymentIntent and every screen. Only the organizer's balance **inside Stripe** is USD (Stripe converts)                                                                                                                                          |
| Where to read real earnings | Dashboard → Balances → Transactions: charge, transfer and Stripe fee for the same payment. Earning = application fee − Stripe's processing fee, and it can be **negative** per ticket on a small fee. "Connect → Collected fees" shows only the fee before Stripe's cost                    |

### Known limitation (write this in the README too)

Real payouts to organizers in India are **out of scope**: Stripe accounts in India are invite-only,
and a US platform cannot create India connected accounts. The POC runs in test mode with a US
platform and US test organizer accounts, charging in INR. A real India launch would need a Stripe
India platform account (invite from Stripe) or Stripe's Global Payouts, both outside this project.

## Open decisions that block a phase

| Decision                                           | Blocks             |
| -------------------------------------------------- | ------------------ |
| Connected account type and country, `on_behalf_of` | 0, 2A, 3           |
| Hold length and release method                     | 3, 6               |
| Refund window, fee on refund, partial refunds      | 7                  |
| Poll or SSE on the return page                     | 4                  |
| Cards only, or UPI and wallets                     | 0, 3               |
| Cart (ticket + sessions in one payment)            | 5 (schema says no) |
