# Payments schema and decisions

The database design for Stripe payments (REG-5, REG-6, REG-7). Code:
[src/db/schemas/payments.schema.ts](../src/db/schemas/payments.schema.ts). Migrations:
`drizzle/0011_payments_schema.sql` and `drizzle/0012_stripe_customer_on_users.sql`. The topics to
learn and implement are in [stripe-integration-topics.md](stripe-integration-topics.md). Pending
work is tracked only in [remaining-work.md](remaining-work.md).

Written 2026-11-23.

## Decisions (agreed)

| #   | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **No Stripe Checkout page.** PaymentIntent on the server + Payment Element on our own page + verified webhook as the source of truth.                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 2   | **Test mode everywhere**, also on the deployed Vercel app (it is a POC). No live keys anywhere. The deployed app has its own test-mode webhook endpoint and `whsec_`.                                                                                                                                                                                                                                                                                                                                                                                 |
| 3   | **Stripe Connect, destination charges.** The ticket money goes to the organizer's connected account, the platform fee stays on the platform. The platform account is in the USA, so organizers in other countries need `on_behalf_of` (check the Stripe docs when building).                                                                                                                                                                                                                                                                          |
| 4   | **Platform fee is a flat amount on top of the ticket, INR only, no percentage.** The buyer pays ticket + fee; the organizer receives the full ticket price. Set by an admin.                                                                                                                                                                                                                                                                                                                                                                          |
| 5   | **The platform fee is charged on every payment: an event ticket and a session seat alike** (changed 2026-11-27, was "ticket only"). It is the same flat fee row, added on top once per payment; the organizer receives the full price. Migration `0016` dropped the two checks that forbade a fee on a session seat and made `platform_fee_setting_id` NOT NULL.                                                                                                                                                                                      |
| 6   | **One payment per item, no cart.** A ticket and each paid session seat are separate PaymentIntents.                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 7   | **`organizer_id` points to `organizer_profiles.id`** (same as `events.organizer_id`), never to `users`.                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 8   | **One shared `registration_status` enum** for events and sessions, with the new value `pending_payment`. Both kinds of registration need the same value, so there is no split.                                                                                                                                                                                                                                                                                                                                                                        |
| 9   | **`users.stripe_customer_id`** (nullable, unique). A Customer is created only on the user's first payment. It is on `users`, not on a profile table: any role can pay (a speaker pays for events they do not speak at), and a `user_profiles` row does not exist for every user (only self sign-up creates one). Never put it in a DTO or API response.                                                                                                                                                                                               |
| 10  | **Fee rows are never edited, only added; a row can be deleted only while it is still scheduled** (`effective_from` in the future). Each payment points to the exact fee row it used, and a row that has started is kept for good.                                                                                                                                                                                                                                                                                                                     |
| 11  | **Speakers of an event enter it free.** `priceFor` in `registration.service.ts` makes the ticket complimentary when the user is a speaker, moderator or host of a non-cancelled session of that event. A speaker of another event pays normally. A free registration creates no payment. **A speaker's ticket also takes no seat** (changed 2026-11-27): it is saved with `event_registrations.ticket_kind = 'complimentary'`, is never counted against the event's capacity, and is never refused with `EVENT_FULL`; this holds on a free event too. |

## Tables

All money is an integer in the smallest unit (paise). The server decides every amount; the client
never sends one.

### `platform_fee_settings`

The platform fee on an event ticket.

| Column                    | Type                | Notes                                                                                                                                |
| ------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `id`                      | uuid PK             |                                                                                                                                      |
| `currency`                | varchar(3), `INR`   | Check: three capital letters                                                                                                         |
| `fee_amount`              | integer             | Paise, check >= 0. `0` switches the fee off (then leave `application_fee_amount` out of the PaymentIntent: Stripe needs it positive) |
| `effective_from`          | timestamptz, now    | The fee in force = newest row of the currency with `effective_from <= now()`                                                         |
| `created_by`              | uuid FK users, null | The admin. `set null` so history survives a deleted admin                                                                            |
| `created_at`/`updated_at` | timestamptz         |                                                                                                                                      |

Unique `(currency, effective_from)` and unique `(id, fee_amount)` (needed by the composite foreign
key of `payments`). **No row for a currency means paying is refused**, never silently charged as 0.
A change is a new row, so old payments keep their fee and the history shows who changed it and when. A **scheduled** row (not started yet) can be cancelled with `DELETE`; the check is part of the SQL `DELETE` (`effective_from > now`), so it cannot race with the fee starting, and the composite foreign key would refuse deleting a used row anyway.

### `organizer_payout_accounts`

The organizer's Stripe connected account.

| Column                                                        | Type                       | Notes                                                                                                         |
| ------------------------------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `id`                                                          | uuid PK                    |                                                                                                               |
| `organizer_id`                                                | uuid FK organizer_profiles | `restrict`: money is owed to this account. Not unique: see the open-account index below                       |
| `stripe_account_id`                                           | text, unique               | `acct_...`, the `transfer_data.destination`                                                                   |
| `details_submitted` / `transfers_enabled` / `payouts_enabled` | boolean, default false     | Filled from Stripe's thin account events and the sync on return                                               |
| `disabled_reason`                                             | text, null                 | Why Stripe restricted the account                                                                             |
| `disconnected_at`                                             | timestamptz, null          | The organizer **paused** the account. Reversible, Stripe is untouched. A paused account takes no new payments |
| `closed_at`                                                   | timestamptz, null          | The account was **closed for good** (replaced, or closed by Stripe). The row stays as payment history         |
| `created_at`/`updated_at`                                     | timestamptz                |                                                                                                               |

A partial unique index `organizer_payout_accounts_one_open_per_organizer` on `(organizer_id)
WHERE closed_at IS NULL` allows any number of closed rows but only **one open row per organizer**.
Every read of "the organizer's account" means the open row. **Replace** closes the old account on
Stripe, sets `closed_at` and inserts a new row with a new `acct_`. The Stripe idempotency key for a
new account is `payout-account:<organizerId>:<number of rows so far>`, so a replacement gets a
genuinely new account instead of Stripe returning the old one.

There is **no status column on purpose** (it could disagree with the booleans). Not ready =
`details_submitted` false; active = `transfers_enabled` and `payouts_enabled`; restricted =
submitted but `transfers_enabled` false. Check `transfers_enabled` when publishing a paid event and
again when creating each payment. Events from connected accounts need a separate webhook endpoint
in the Stripe dashboard.

### `payments`

One row per PaymentIntent.

| Column                                             | Notes                                                                                                                                                           |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `user_id`                                          | The buyer, FK users, `restrict`                                                                                                                                 |
| `organizer_id`                                     | Who is owed, FK organizer_profiles, `restrict`. Kept here so "all payments of organizer X" is one query                                                         |
| `kind`                                             | `event_ticket` or `session_seat`                                                                                                                                |
| `event_registration_id`, `session_registration_id` | Exactly one is set and it matches `kind`. FKs `restrict`                                                                                                        |
| `item_amount`                                      | Ticket or session price copied at purchase time. Check > 0 (a free item never creates a payment)                                                                |
| `platform_fee_setting_id`                          | The fee row used. Always set (NOT NULL), for a ticket and a session seat alike                                                                                  |
| `platform_fee_amount`                              | The fee in paise, default 0. Copied from the fee row, for a ticket and a session seat alike                                                                     |
| `total_amount`                                     | **Generated by Postgres** (`item_amount + platform_fee_amount`), stored, not null. It is the PaymentIntent amount; the webhook compares it with Stripe's amount |
| `currency`                                         | Copied from the event, check: three capital letters                                                                                                             |
| `stripe_payment_intent_id`                         | Null until the Stripe call succeeds, unique                                                                                                                     |
| `status`                                           | `payment_status`, default `pending`                                                                                                                             |
| `failure_reason`                                   | The last decline message, shown to the buyer                                                                                                                    |
| `refunded_amount`                                  | Total refunded so far                                                                                                                                           |
| `expires_at`                                       | End of the seat hold. A cleanup job cancels pending payments after this                                                                                         |
| `paid_at`                                          | Set when the webhook confirms payment, kept after a refund                                                                                                      |

**Why `platform_fee_amount` is copied and also linked:** Postgres cannot build the generated
`total_amount` from a column in another table. A **composite foreign key**
`(platform_fee_setting_id, platform_fee_amount)` → `platform_fee_settings(id, fee_amount)` makes the
copy provably equal to the fee row, and `ON DELETE restrict` stops a used fee row from being
deleted. Every payment has a fee row, so the key is always checked. Nothing in
the database stops someone editing a fee row by hand; the app never exposes an update.

**Check constraints**

| Constraint                                | Rule                                                                                                                                                                                            |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `payments_kind_matches_registration`      | `event_ticket` has only an event registration, `session_seat` only a session registration                                                                                                       |
| `payments_item_amount_positive`           | `item_amount > 0`                                                                                                                                                                               |
| `payments_fee_non_negative`               | `platform_fee_amount >= 0`                                                                                                                                                                      |
| `payments_currency_three_letters`         | Three capital letters                                                                                                                                                                           |
| `payments_refunded_within_total`          | `0 <= refunded_amount <= total_amount`                                                                                                                                                          |
| `payments_paid_at_matches_status`         | `paid_at` is set exactly when status is `succeeded`, `partially_refunded` or `refunded`                                                                                                         |
| `payments_refunded_status_matches_amount` | `refunded` = `refunded_amount = total_amount`; `partially_refunded` = `0 < refunded_amount < total_amount`; `succeeded` = `refunded_amount = 0` (a paid payment); `pending` and `cancelled` = 0 |

**Indexes:** one `pending` payment per event registration and one per session registration
(partial unique indexes on `status = 'pending'`, so a retry reuses the open payment);
`(organizer_id, status)` for reports; `(status, expires_at)` for the cleanup job; `user_id`; each
registration id; `platform_fee_setting_id`.

### `refunds` (migration `0018`, 2026-11-27)

One row per refund of a payment: **how much, why, and where it stands**. The refund points **to** its
payment (`refunds.payment_id → payments.id`); one payment can have several rows (a failed attempt and its
retry). The payment keeps the running total in `refunded_amount` and the stage in `status`, both set only when
Stripe's verified `charge.refunded` webhook (or our own read of the refund in the next job run) confirms the
money went back.

| Column             | Notes                                                                                                         |
| ------------------ | ------------------------------------------------------------------------------------------------------------- |
| `payment_id`       | FK `payments`, `restrict`                                                                                     |
| `amount`           | Paise, `> 0`: the **price** when the user cancelled, the **whole total** when the organizer did               |
| `reason`           | `user_cancelled` or `organizer_cancelled` (written when the debt is made, never guessed from state later)     |
| `status`           | `pending` (owed, not confirmed), `succeeded` (confirmed, `refunded_at` set), `failed` (Stripe refused: admin) |
| `stripe_refund_id` | Null until the Stripe call is made. Unique                                                                    |
| `failure_reason`   | Stripe's reason, for failed rows                                                                              |
| `refunded_at`      | Set exactly when `status = succeeded` (check)                                                                 |

**A `pending` row is a to-do list.** The cancel that owes the money inserts it **in its own transaction**, so a
cancel can never lose its refund; Stripe is called after the commit, and a job sends whatever is still pending.
The **row's own id is the Stripe idempotency key** (`refund:<id>`), so one row is never refunded twice. The
partial unique index `refunds_one_live_per_payment` (`payment_id` where `status IN ('pending','succeeded')`) lets
a payment have at most one refund that is waiting or done, so a double click, or the user and the organizer
cancelling at the same moment, owes the money once.

### `stripe_webhook_events`

| Column                    | Notes                                                                                   |
| ------------------------- | --------------------------------------------------------------------------------------- |
| `id` (text PK)            | Stripe's `evt_...`. A repeated delivery fails the insert, so each event is applied once |
| `type`                    | For debugging                                                                           |
| `created_at`/`updated_at` |                                                                                         |

The webhook handler inserts here first, in the same transaction as the state change.

### Other changes

- `registration_status` gains `pending_payment`: the seat is held but unpaid, with no QR and no
  check-in yet.
- `users.stripe_customer_id`: see decision 9.

## Enums

**`payment_kind`**: `event_ticket` (entry to the event, carries the fee), `session_seat` (extra
price for one session's seat, carries the same fee).

**`payment_status`**

| Value                | Meaning                                                                                                    |
| -------------------- | ---------------------------------------------------------------------------------------------------------- |
| `pending`            | Waiting for payment; the seat is held until `expires_at`. A declined card stays here with `failure_reason` |
| `succeeded`          | The verified webhook confirmed payment and nothing has gone back                                           |
| `partially_refunded` | Part went back: a user's cancel returns the price and the platform fee stays (`refunded_amount` = price)   |
| `cancelled`          | Never paid: the hold expired or it was abandoned                                                           |
| `refunded`           | The full total went back to the buyer                                                                      |

**`registration_status`**: `registered` (free, or paid and confirmed), `cancelled`, `pending_payment`.

## Example: DevFest ticket, ₹1,500, fee ₹50

| Item                                      | Paise  | Goes to                       |
| ----------------------------------------- | ------ | ----------------------------- |
| `item_amount`                             | 150000 | Organizer's connected account |
| `platform_fee_amount`                     | 5000   | Platform account              |
| `total_amount` (the PaymentIntent amount) | 155000 | Buyer pays ₹1,550             |

A paid session seat of ₹499 carries the same fee row: `item_amount` 49900, fee 5000, total 54900
(the buyer pays ₹549, the organizer receives ₹499, the platform keeps ₹50).

| Moment                         | `payments`                                     | Registration      |
| ------------------------------ | ---------------------------------------------- | ----------------- |
| Click Register on a paid event | `pending`, item 150000, fee 5000, total 155000 | `pending_payment` |
| Webhook: payment succeeded     | `succeeded`, `paid_at` set                     | `registered`      |
| Event cancelled, full refund   | `refunded`, `refunded_amount = 155000`         | `cancelled`       |

## Rules for the code that uses this schema

- The server reads the price from `events.ticket_price` / `sessions.price` and the fee from the
  fee row in force. If a ticket's currency has no fee row, refuse to create the payment.
- Do not call Stripe inside the database transaction that holds the seat lock. Create the
  registration and payment rows first, then the PaymentIntent, then store its id.
- Seat counts must include unexpired `pending_payment` holds. Today's queries only count
  `registered` (to change with the payment service).
- Send `application_fee_amount` for every payment (ticket and session seat) whose fee is above 0.
- Never show `stripe_customer_id`, `stripe_payment_intent_id` or `stripe_account_id` in a DTO.

## Not decided yet (goes into the Q&A and the plan)

- Cancel and refund policy: does the fee come back when a user cancels their own ticket (the
  schema handles both). **Decided 2026-11-26 and built in Phase 7:** a user's cancel returns the price only
  (status `partially_refunded`), an organizer's returns price and fee (status `refunded`).
- A user who paid and is **later added as a speaker** of that event: keep the paid ticket, or
  refund automatically?
- Seat hold length and how holds are released (lazy count, cron, or both).
- Cards only, or also UPI (UPI adds a `processing` state that `payment_status` does not have).
- Return page: poll first or live SSE push.
- Which country the test connected accounts use (affects `on_behalf_of`).
- Seeding the first fee row (5000 paise, INR); until it exists, paying is refused.

## Migration history (lesson)

| File                            | State                                                                                                                          |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `0011_payments_schema`          | Already applied on Neon. Creates the 4 tables, the 2 enums, `pending_payment`, and put `stripe_customer_id` on `user_profiles` |
| `0012_stripe_customer_on_users` | Moves the column to `users` (drops it from `user_profiles`)                                                                    |

`0016_optimal_mach_iv` (2026-11-27, **applied**): drops `payments_fee_setting_matches_kind` and
`payments_session_seat_has_no_fee`, and makes `payments.platform_fee_setting_id` NOT NULL, because a
session seat now carries the platform fee.

`0017_overconfident_firebrand` (2026-11-27): adds the
`ticket_kind` enum (`standard`, `complimentary`) and `event_registrations.ticket_kind` (NOT NULL, default
`standard`), then backfills old rows: a registration on a paid event with no payment row can only be a
speaker's, so it becomes `complimentary`. Speakers of a FREE event who registered before this stay
`standard` (nothing in the old data says they were speakers).

`0017_overconfident_firebrand` is **applied** (2026-11-27).

`0018_condemned_red_ghost` (2026-11-27, **not applied yet**: read it, then `pnpm db:migrate`): adds the
`partially_refunded` payment status, the `refund_reason` and `refund_status` enums and the `refunds` table with
its two indexes, and rewrites the two payment checks above. **The two checks compare `status::text`** because
Postgres refuses to use a value added with `ALTER TYPE` in the same transaction that added it; the checks would
otherwise fail the whole migration. Safe on existing data: no payment is partially refunded yet, and every
`succeeded` payment has `refunded_amount = 0`.

`0011` was once regenerated after it had been applied, which made drizzle try to run it again and
fail on `CREATE TYPE` (`drizzle-kit migrate` hid the real error behind an SSL warning and
`exit code 1`). **Never edit or regenerate an applied migration; add a new numbered one.** drizzle
decides what is pending from the `when` timestamp in `drizzle/meta/_journal.json`, so its entry
for `0011` must stay `1795431924687`, the value Neon recorded.
