import "server-only";
import type { CurrentUser } from "../../../core/auth/server/auth-session";
// Direct file imports: the core/http barrel also pulls in the route wrapper and cookies.
import {
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
} from "../../../core/http/errors";
import { describeError } from "../../../core/http/safe-error";
import type {
  EarningsPayoutDetailDto,
  EarningsPayoutsMeta,
  EarningsPayoutsQuery,
  EarningsPayoutsSummaryDto,
  EarningsPayoutsSummaryQuery,
  PayoutRowDto,
} from "../schemas/earnings-payouts.schemas";
import { periodStart } from "../utils/earnings-range";
import { payoutFailureMessage } from "../utils/payout-failure";
import {
  earningsRepository,
  type EarningsRepository,
} from "./earnings.repository";
import * as stripeEarningsGateway from "./stripe-earnings.gateway";
import type { PayoutView } from "./stripe-earnings.gateway";

type Actor = Pick<CurrentUser, "id">;

/** The most payouts read from one Stripe account (the newest). Weekly payouts: about 10 years. */
export const MAX_PAYOUTS_PER_ACCOUNT = 500;
const RECENT_COUNT = 4;

export type EarningsPayoutsServiceDeps = {
  repository: Pick<
    EarningsRepository,
    "findOrganizerId" | "listPayoutAccounts"
  >;
  gateway: Pick<
    typeof stripeEarningsGateway,
    "listPayouts" | "listPayoutsPage" | "retrievePayout"
  >;
  now?: () => Date;
};

/** One payout for the browser: our words, no Stripe code, no account id. */
export function toPayoutRow(view: PayoutView): PayoutRowDto {
  return {
    id: view.id,
    sentAt: view.createdAt.toISOString(),
    arrivesAt: view.arrivesAt?.toISOString() ?? null,
    amountCents: view.amountCents,
    bankLabel: view.bankLabel ?? "Bank account",
    status: view.status,
    failureMessage:
      view.status === "failed" ? payoutFailureMessage(view.failureCode) : null,
  };
}

export function createEarningsPayoutsService({
  repository,
  gateway,
  now = () => new Date(),
}: EarningsPayoutsServiceDeps) {
  const unavailable = () =>
    new ServiceUnavailableError(
      "STRIPE_UNAVAILABLE",
      "Stripe is not available right now. Please try again.",
    );

  /** The signed-in organizer's own accounts. 403 for a user with no organizer profile. */
  async function accountsOf(actor: Actor) {
    const organizerId = await repository.findOrganizerId(actor.id);
    if (!organizerId) throw new ForbiddenError();
    return repository.listPayoutAccounts(organizerId);
  }

  /**
   * Every payout of every one of the organizer's accounts (closed ones too: they own old payouts),
   * newest first. The account ids come from OUR rows, never from the request.
   *
   * A closed account Stripe cannot read is skipped, so it cannot hide the open account's payouts.
   * But if the OPEN account cannot be read (or none can), a half list would look like a full one,
   * so the answer is a 503 and the screen says Stripe did not answer. Failures are logged without
   * data (describeError).
   */
  async function loadPayouts(actor: Actor): Promise<PayoutView[]> {
    const accounts = await accountsOf(actor);
    const results = await Promise.all(
      accounts.map(async (row) => {
        try {
          return await gateway.listPayouts(row.stripeAccountId, {
            max: MAX_PAYOUTS_PER_ACCOUNT,
          });
        } catch (error) {
          console.error(
            "[earnings] Stripe payouts list failed:",
            describeError(error),
          );
          return null;
        }
      }),
    );
    const openFailed = accounts.some(
      (row, index) => row.closedAt === null && results[index] === null,
    );
    if (openFailed || (accounts.length > 0 && results.every((r) => !r))) {
      throw unavailable();
    }
    return results
      .flatMap((result) => result?.payouts ?? [])
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  /**
   * One page of the organizer's payouts for the Payouts tab, newest first, with Stripe's own cursor
   * paging passed straight through (one Stripe call per page, nothing read in advance):
   * - no cursor: the newest page; `hasNext` is Stripe's `has_more`;
   * - `after` (older payouts): there is a page before it, so `hasPrevious` is true, and `hasNext`
   *   is `has_more`;
   * - `before` (newer payouts): there is a page after it (the one we came from), so `hasNext` is
   *   true, and `hasPrevious` is `has_more`.
   * The cursors handed back are the page's last and first payouts.
   *
   * A cursor belongs to ONE Stripe account, so only the organizer's current account is listed: the
   * open one, or (when none is open) the most recently created closed one. `hasClosedAccounts` tells
   * the screen to say that an earlier account's payouts are not listed (a single payout of any of
   * the organizer's accounts can still be opened). The account id comes from OUR rows, never from
   * the request. No account at all is an empty page, not an error. If Stripe does not answer the
   * answer is a 503: "no payouts" would be a lie.
   */
  async function listPayouts(
    actor: Actor,
    query: EarningsPayoutsQuery,
  ): Promise<{ items: PayoutRowDto[]; meta: EarningsPayoutsMeta }> {
    const accounts = await accountsOf(actor);
    // Newest first: the open account, else the newest of the closed ones.
    const current =
      accounts.find((row) => row.closedAt === null) ?? accounts[0];
    const hasClosedAccounts = accounts.some((row) => row.closedAt !== null);
    const empty = {
      items: [],
      meta: {
        pageSize: query.pageSize,
        hasNext: false,
        hasPrevious: false,
        nextCursor: null,
        previousCursor: null,
        hasClosedAccounts,
      },
    };
    if (!current) return empty;

    let page: Awaited<ReturnType<typeof gateway.listPayoutsPage>>;
    try {
      page = await gateway.listPayoutsPage(current.stripeAccountId, {
        from: periodStart(query.period, now()) ?? undefined,
        status: query.status === "all" ? undefined : query.status,
        limit: query.pageSize,
        startingAfter: query.after,
        endingBefore: query.before,
      });
    } catch (error) {
      console.error(
        "[earnings] Stripe payouts page failed:",
        describeError(error),
      );
      throw unavailable();
    }
    const goingBack = query.before !== undefined;
    const items = page.payouts.map(toPayoutRow);
    return {
      items,
      meta: {
        pageSize: query.pageSize,
        hasNext: goingBack ? items.length > 0 : page.hasMore,
        hasPrevious: goingBack
          ? page.hasMore
          : query.after !== undefined && items.length > 0,
        nextCursor: items.at(-1)?.id ?? null,
        previousCursor: items[0]?.id ?? null,
        hasClosedAccounts,
      },
    };
  }

  /**
   * What the overview needs from the payouts: the newest few, the failed one to warn about, and how
   * much reached the bank in the period.
   * - Failed payout to warn about: the latest failed payout, unless a newer payout is already
   *   pending, on its way or paid (then the money went out again and there is nothing to warn about).
   * - "Paid to your bank": paid payouts whose arrival day is inside the period.
   */
  async function getSummary(
    actor: Actor,
    query: EarningsPayoutsSummaryQuery,
  ): Promise<EarningsPayoutsSummaryDto> {
    const payouts = await loadPayouts(actor);
    const from = periodStart(query.period, now());

    const failedIndex = payouts.findIndex(
      (payout) => payout.status === "failed",
    );
    const wentOutAgain =
      failedIndex > 0 &&
      payouts
        .slice(0, failedIndex)
        .some((payout) =>
          ["pending", "in_transit", "paid"].includes(payout.status),
        );
    const failed =
      failedIndex >= 0 && !wentOutAgain ? payouts[failedIndex] : null;

    const paid = payouts.filter(
      (payout) =>
        payout.status === "paid" &&
        payout.arrivesAt !== null &&
        (!from || payout.arrivesAt >= from),
    );
    return {
      recent: payouts.slice(0, RECENT_COUNT).map(toPayoutRow),
      failedPayout: failed ? toPayoutRow(failed) : null,
      paidToBankCents: paid.reduce(
        (sum, payout) => sum + payout.amountCents,
        0,
      ),
      paidCount: paid.length,
    };
  }

  /**
   * One payout, by the id in the address. It is looked up AS each of the organizer's own accounts;
   * Stripe answers "No such payout" for a payout of another account, so someone else's id and an
   * unknown id are the same 404 (never "forbidden", which would confirm the id exists).
   * An account Stripe cannot read is skipped if it is closed; if no account has the payout and an
   * OPEN account could not be read, the answer is 503, not a false 404.
   */
  async function getPayout(
    actor: Actor,
    payoutId: string,
  ): Promise<EarningsPayoutDetailDto> {
    const accounts = await accountsOf(actor);
    const results = await Promise.all(
      accounts.map(async (row) => {
        try {
          return {
            view: await gateway.retrievePayout(row.stripeAccountId, payoutId),
            failed: false,
          };
        } catch (error) {
          console.error(
            "[earnings] Stripe payout retrieve failed:",
            describeError(error),
          );
          return { view: null, failed: true };
        }
      }),
    );
    const found = results.find((result) => result.view)?.view;
    if (found) {
      return {
        payout: toPayoutRow(found),
        createdAt: found.createdAt.toISOString(),
      };
    }
    const openFailed = accounts.some(
      (row, index) => row.closedAt === null && results[index]?.failed,
    );
    if (openFailed) throw unavailable();
    throw new NotFoundError("Payout not found");
  }

  return { listPayouts, getSummary, getPayout };
}

export type EarningsPayoutsService = ReturnType<
  typeof createEarningsPayoutsService
>;

export const earningsPayoutsService = createEarningsPayoutsService({
  repository: earningsRepository,
  gateway: stripeEarningsGateway,
});
