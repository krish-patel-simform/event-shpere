import "server-only";
import type { CurrentUser } from "../../../core/auth/server/auth-session";
// Direct file imports: the core/http barrel also pulls in the route wrapper and cookies.
import {
  ForbiddenError,
  ServiceUnavailableError,
} from "../../../core/http/errors";
import { reportFailure } from "../../../core/http/report-failure";
import { throwIfStaleCursor } from "../../../core/http/stale-cursor";
import type {
  EarningsLedgerLineDto,
  EarningsTransactionsMeta,
  EarningsTransactionsQuery,
} from "../schemas/earnings-transactions.schemas";
import { periodStart } from "../utils/earnings-range";
import {
  earningsRepository,
  type EarningsRepository,
} from "./earnings.repository";
import * as stripeEarningsGateway from "./stripe-earnings.gateway";
import type { LedgerLineView } from "./stripe-earnings.gateway";

type Actor = Pick<CurrentUser, "id">;

export type EarningsTransactionsServiceDeps = {
  repository: Pick<
    EarningsRepository,
    "findOrganizerId" | "listPayoutAccounts"
  >;
  gateway: Pick<typeof stripeEarningsGateway, "listLedgerPage">;
  now?: () => Date;
};

/** One ledger line for the browser: Stripe's own fields in our names, no account id. */
export function toLedgerLineRow(view: LedgerLineView): EarningsLedgerLineDto {
  return {
    id: view.id,
    type: view.type,
    amountCents: view.amountCents,
    platformFeeCents: view.feeCents,
    netCents: view.netCents,
    status: view.status,
    availableOn: view.availableOn.toISOString(),
    createdAt: view.createdAt.toISOString(),
  };
}

export function createEarningsTransactionsService({
  repository,
  gateway,
  now = () => new Date(),
}: EarningsTransactionsServiceDeps) {
  /**
   * One page of the signed-in organizer's own Stripe ledger, newest first, with Stripe's own cursor
   * paging passed straight through (one Stripe call per page, nothing read in advance):
   * - no cursor: the newest page; `hasNext` is Stripe's `has_more`;
   * - `after` (older lines): there is a page before it, so `hasPrevious` is true, and `hasNext` is
   *   `has_more`;
   * - `before` (newer lines): there is a page after it (the one we came from), so `hasNext` is
   *   true, and `hasPrevious` is `has_more`.
   * The cursors handed back are the page's last and first lines.
   *
   * Which account: the organizer's CURRENT payout account (the open one, or the newest closed one
   * when none is open), taken from OUR `organizer_payout_accounts` rows, never from the request. A
   * cursor only means something inside one Stripe account, so lines of an earlier closed account are
   * not listed (`hasClosedAccounts` tells the screen to say so). No account at all: an empty page. A
   * user who has the permission but no organizer profile gets 403. If Stripe does not answer the
   * answer is a 503: "no transactions" would be a lie. The failure is logged without data.
   */
  async function listTransactions(
    actor: Actor,
    query: EarningsTransactionsQuery,
  ): Promise<{
    items: EarningsLedgerLineDto[];
    meta: EarningsTransactionsMeta;
  }> {
    const organizerId = await repository.findOrganizerId(actor.id);
    if (!organizerId) throw new ForbiddenError();

    // Newest account first (the repository orders them): the open one, else the newest closed one.
    const accounts = await repository.listPayoutAccounts(organizerId);
    const account =
      accounts.find((row) => row.closedAt === null) ?? accounts[0];
    const hasClosedAccounts = accounts.some(
      (row) => row !== account && row.closedAt !== null,
    );
    const empty = {
      pageSize: query.pageSize,
      hasNext: false,
      hasPrevious: false,
      nextCursor: null,
      previousCursor: null,
      hasClosedAccounts,
    };
    if (!account) return { items: [], meta: empty };

    let page: Awaited<ReturnType<typeof gateway.listLedgerPage>>;
    try {
      page = await gateway.listLedgerPage(account.stripeAccountId, {
        from: periodStart(query.period, now()) ?? undefined,
        type: query.type === "all" ? undefined : query.type,
        limit: query.pageSize,
        startingAfter: query.after,
        endingBefore: query.before,
      });
    } catch (error) {
      throwIfStaleCursor(error);
      reportFailure("[earnings] Stripe ledger failed:", error);
      throw new ServiceUnavailableError(
        "STRIPE_UNAVAILABLE",
        "Stripe is not available right now. Please try again.",
      );
    }

    const goingBack = query.before !== undefined;
    const items = page.lines.map(toLedgerLineRow);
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

  return { listTransactions };
}

export type EarningsTransactionsService = ReturnType<
  typeof createEarningsTransactionsService
>;

export const earningsTransactionsService = createEarningsTransactionsService({
  repository: earningsRepository,
  gateway: stripeEarningsGateway,
});
