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
event tickets only, never on session seats · the organizer gets the full ticket price · the
**webhook is the only thing that confirms money**.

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
| 5     | Pay for a session seat (no fee)        | 3, 4       | same flow, `session_seat`, no platform fee                    | REG-5, REG-3          |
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
5. **Stripe CLI** installed and logged in (`stripe login`); `stripe listen --forward-to
localhost:3000/api/webhooks/stripe` prints the local `whsec_…`.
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
- `POST /api/webhooks/stripe`: read the raw body, verify `Stripe-Signature`, 400 on a bad signature.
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

**Decisions for 2C (write the answer here before building):** default card rule · maximum saved cards
(suggest 5) · is "Payment methods" under profile settings or its own page.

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

Same code path as Phase 3 and 4 with kind `session_seat`: **no platform fee**
(`platform_fee_amount` is 0 and `platform_fee_setting_id` null, the schema check enforces it), amount
from `sessions.price`, the session's registration row instead of the event's. Replaces today's
`PAYMENT_NOT_AVAILABLE_YET` response. A user who registered for the event and wants a paid session
makes a second, separate payment (one payment per item, decided). Decide in the Q&A whether a cart
(ticket + sessions in one PaymentIntent) is ever wanted; the schema says no.

**Done when:** a paid session is booked end to end with no fee line, and the seat count is right.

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

**Goal:** money goes back correctly in every case. **Policy first** (open decision 3), because it
changes the code.

Cases:

| Case                                         | What happens                                                                |
| -------------------------------------------- | --------------------------------------------------------------------------- |
| User cancels an **unpaid** hold              | cancel the PaymentIntent, release the seat. No refund                       |
| User cancels a **paid** ticket (allowed)     | refund, registration `cancelled`, seat freed, in one transaction            |
| Organizer or admin cancels an event/session  | bulk refund of every paid registration (background job, batched, resumable) |
| Payment succeeded but seat is gone (Phase 6) | automatic full refund                                                       |
| Partial refund (organizer goodwill)          | optional, `refunded_amount` < total, status stays `succeeded`               |

How a refund is made with destination charges:

- `refunds.create({ payment_intent, amount?, reverse_transfer: true, refund_application_fee: ? ,
metadata }, { idempotencyKey })`.
- `reverse_transfer: true` pulls the ticket money back from the organizer's account (without it the
  platform pays the refund from its own balance).
- `refund_application_fee`: **policy choice.** True returns the ₹50 fee to the buyer; false keeps it.
  Suggest: full refund returns the fee when **we or the organizer** cancel, keeps it when the **user**
  cancels late. Stripe's own processing fee is generally not returned on a refund (check the pricing
  page), so every refund costs the platform that amount: say so in the policy.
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

**Decisions before building:** refund window (until when can a user cancel) · is the fee returned ·
who may refund partially (organizer, admin, both) · user paid then became a speaker of that event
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

| Piece                                                 | State                                    |
| ----------------------------------------------------- | ---------------------------------------- |
| Payment schema (tables, enums, migrations 0011, 0012) | Done, applied on Neon                    |
| Platform fee: GET/POST/DELETE API and admin page      | Done, not yet tried by hand against Neon |
| Payout accounts admin page                            | UI only, sample data (Static badge)      |
| `stripe` package, env vars, client, webhook route     | **Not started** (Phase 1)                |
| Everything from Phase 2 on                            | Not started                              |

## Status tracking

Update this table as phases are verified (same habit as the requirements catalog).

| Phase | Status      | Note |
| ----- | ----------- | ---- |
| 0     | Not started |      |
| 1     | Not started |      |
| 2A    | Not started |      |
| 2B    | Not started |      |
| 2C    | Not started |      |
| 3     | Not started |      |
| 4     | Not started |      |
| 5     | Not started |      |
| 6     | Not started |      |
| 7     | Not started |      |
| 8     | Not started |      |
| 9     | Not started |      |
| 10    | Not started |      |

## Decisions made in Phase 0

_Fill in when done:_ connected account type · connected account country for organizers · whether
`on_behalf_of` is needed · cards only or more · INR charge confirmed on a test connected account.

## Open decisions that block a phase

| Decision                                           | Blocks             |
| -------------------------------------------------- | ------------------ |
| Connected account type and country, `on_behalf_of` | 0, 2A, 3           |
| Default card rule and saved-card limit             | 2C                 |
| Hold length and release method                     | 3, 6               |
| Refund window, fee on refund, partial refunds      | 7                  |
| Poll or SSE on the return page                     | 4                  |
| Cards only, or UPI and wallets                     | 0, 3               |
| Cart (ticket + sessions in one payment)            | 5 (schema says no) |
