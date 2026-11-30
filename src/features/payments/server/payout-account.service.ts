import "server-only";
import { env } from "../../../config/env";
import type { OrganizerPayoutAccount } from "../../../db/schemas";
import type { CurrentUser } from "../../../core/auth/server/auth-session";
// Direct file imports: the core/http barrel also pulls in the route wrapper and cookies.
import {
  ConflictError,
  ForbiddenError,
  ServiceUnavailableError,
} from "../../../core/http/errors";
import { describeError } from "../../../core/http/safe-error";
import { PAYMENT_ROUTES } from "../routes";
import type {
  AdminPayoutAccountDto,
  PayoutAccountDto,
} from "../schemas/stripe-payout-account.schema";
import {
  toAdminPayoutAccountDto,
  toPayoutAccountDto,
} from "./payout-account.dto";
import { toPayoutAccountSnapshot } from "./payout-account.mapper";
import {
  payoutAccountRepository,
  type PayoutAccountRepository,
} from "./payout-account.repository";
import * as stripeConnectGateway from "./stripe-connect.gateway";

export type PayoutAccountServiceDeps = {
  payoutAccountRepository: Pick<
    PayoutAccountRepository,
    | "findOrganizerForOnboarding"
    | "hasPaymentsInFlight"
    | "findByOrganizerId"
    | "countByOrganizerId"
    | "findByStripeAccountId"
    | "insertIfAbsent"
    | "setPaused"
    | "markClosed"
    | "updateFlags"
    | "listForAdmin"
  >;
  gateway: Pick<
    typeof stripeConnectGateway,
    | "createRecipientAccount"
    | "createOnboardingLink"
    | "retrieveAccount"
    | "createDashboardLink"
    | "closeAccount"
  >;
  /** Base URL of this app, used to build the links Stripe sends the organizer back to. */
  appUrl: string;
  now?: () => Date;
};

export function createPayoutAccountService({
  payoutAccountRepository: repository,
  gateway,
  appUrl,
  now = () => new Date(),
}: PayoutAccountServiceDeps) {
  const payoutPageUrl = (query: string) =>
    `${appUrl.replace(/\/$/, "")}${PAYMENT_ROUTES.organizerPayout}?stripe=${query}`;

  /**
   * Every Stripe call goes through here. A Stripe failure is logged without data (describeError)
   * and the caller only sees a generic 503: Stripe's own message never reaches the user.
   */
  async function withStripe<T>(
    action: string,
    call: () => Promise<T>,
  ): Promise<T> {
    try {
      return await call();
    } catch (error) {
      console.error(
        `[payments] Stripe ${action} failed:`,
        describeError(error),
      );
      throw new ServiceUnavailableError(
        "STRIPE_UNAVAILABLE",
        "Stripe is not available right now. Please try again.",
      );
    }
  }

  /**
   * A buyer who is paying right now may already hold a PaymentIntent whose money goes to the
   * current account. Closing or pausing it under them would make that payment fail or get stuck,
   * so both are refused until the open holds are over (at most one hold length).
   */
  async function refuseWhilePaymentsInFlight(
    organizerId: string,
  ): Promise<void> {
    if (await repository.hasPaymentsInFlight(organizerId, now())) {
      throw new ConflictError(
        "PAYMENTS_IN_FLIGHT",
        "Someone is paying for one of your events right now. Try again in a few minutes",
      );
    }
  }

  /** The organizer behind the session. They are never read from a request: that is ownership. */
  async function requireOrganizer(userId: string) {
    const organizer = await repository.findOrganizerForOnboarding(userId);
    if (!organizer) throw new ForbiddenError();
    return organizer;
  }

  /**
   * Stripe is the source of truth and our row is a copy of it. The copy goes stale on its own:
   * Stripe verifies details later, restricts an account, or the organizer changes something in
   * their Stripe dashboard, none of which goes through this app. So we read Stripe again and write
   * what it says. The update returns the new row, so there is no second query.
   */
  async function syncRow(
    row: OrganizerPayoutAccount,
  ): Promise<OrganizerPayoutAccount> {
    const account = await withStripe("account retrieve", () =>
      gateway.retrieveAccount(row.stripeAccountId),
    );
    const updated = await repository.updateFlags(
      row.stripeAccountId,
      toPayoutAccountSnapshot(account),
    );
    return updated ?? row;
  }

  type Organizer = Awaited<ReturnType<typeof requireOrganizer>>;

  /** Only a verified organizer may connect Stripe. */
  function assertVerified(organizer: Organizer) {
    if (!organizer.verifiedAt) {
      throw new ForbiddenError(
        "Your organizer account has not been verified yet",
        "ORGANIZER_NOT_VERIFIED",
      );
    }
  }

  /**
   * Creates a NEW Stripe account and its row. Stripe first, then the row: a row without a Stripe
   * account would be worse than the reverse. The idempotency key holds the number of accounts the
   * organizer already had, so a double click returns the same Stripe account, but a replacement
   * (one more row) gets a different key and so a really new account.
   */
  async function createAccountFor(
    organizer: Organizer,
  ): Promise<OrganizerPayoutAccount> {
    const generation = await repository.countByOrganizerId(
      organizer.organizerId,
    );
    const created = await withStripe("account create", () =>
      gateway.createRecipientAccount({
        organizerId: organizer.organizerId,
        email: organizer.email,
        displayName: organizer.organizationName,
        idempotencyKey: `payout-account:${organizer.organizerId}:${generation}`,
      }),
    );
    const account = await repository.insertIfAbsent({
      organizerId: organizer.organizerId,
      stripeAccountId: created.id,
    });
    if (account.stripeAccountId === created.id) {
      await repository.updateFlags(
        created.id,
        toPayoutAccountSnapshot(created),
      );
    }
    return account;
  }

  /** A single-use Stripe onboarding URL for an account. */
  async function onboardingUrl(accountId: string): Promise<{ url: string }> {
    const url = await withStripe("onboarding link", () =>
      gateway.createOnboardingLink(accountId, {
        returnUrl: payoutPageUrl("return"),
        refreshUrl: payoutPageUrl("refresh"),
      }),
    );
    return { url };
  }

  return {
    /**
     * Starts (or resumes) onboarding on Stripe's hosted page and returns its single-use URL.
     * Creates the Stripe account the first time only. The permission
     * (PAYOUT_ACCOUNT_MANAGE_OWN) is checked by the route wrapper.
     */
    async startOnboarding(
      currentUser: Pick<CurrentUser, "id">,
    ): Promise<{ url: string }> {
      const organizer = await requireOrganizer(currentUser.id);
      assertVerified(organizer);

      const account =
        (await repository.findByOrganizerId(organizer.organizerId)) ??
        (await createAccountFor(organizer));
      if (account.disconnectedAt) {
        throw new ConflictError(
          "PAYOUT_ACCOUNT_DISCONNECTED",
          "Your Stripe account is disconnected. Connect it again first",
        );
      }
      return onboardingUrl(account.stripeAccountId);
    },

    /**
     * Pauses the account: it stays on Stripe untouched, but paid events stop taking payments until
     * the organizer connects it again. Pausing twice is harmless. Refused with 409
     * PAYMENTS_IN_FLIGHT while a buyer is paying (an unexpired pending payment).
     */
    async disconnect(
      currentUser: Pick<CurrentUser, "id">,
    ): Promise<PayoutAccountDto> {
      const organizer = await requireOrganizer(currentUser.id);
      const row = await repository.findByOrganizerId(organizer.organizerId);
      if (!row) {
        throw new ConflictError(
          "ONBOARDING_NOT_STARTED",
          "You have no Stripe account to disconnect",
        );
      }
      if (row.disconnectedAt) return toPayoutAccountDto(row);

      await refuseWhilePaymentsInFlight(organizer.organizerId);
      const paused = await repository.setPaused(row.id, true);
      return toPayoutAccountDto(paused ?? row);
    },

    /**
     * Connects a paused account again: the same Stripe account, no new onboarding. We read Stripe
     * once so the state shown is current (the organizer may be asked to finish something).
     */
    async reconnect(
      currentUser: Pick<CurrentUser, "id">,
    ): Promise<PayoutAccountDto> {
      const organizer = await requireOrganizer(currentUser.id);
      assertVerified(organizer);
      const row = await repository.findByOrganizerId(organizer.organizerId);
      if (!row) {
        throw new ConflictError(
          "ONBOARDING_NOT_STARTED",
          "You have no Stripe account to connect again",
        );
      }
      const resumed = row.disconnectedAt
        ? ((await repository.setPaused(row.id, false)) ?? row)
        : row;
      const fresh = await syncRow(resumed);
      if (fresh.closedAt) {
        throw new ConflictError(
          "ONBOARDING_NOT_STARTED",
          "That Stripe account was closed. Connect a new one",
        );
      }
      return toPayoutAccountDto(fresh);
    },

    /**
     * Replaces the account: closes the current one on Stripe (permanent), keeps its row as history
     * and creates a new account with a new row. Returns the new account's onboarding URL. Refused
     * with 409 PAYMENTS_IN_FLIGHT while a buyer is paying, like disconnect.
     */
    async replace(
      currentUser: Pick<CurrentUser, "id">,
    ): Promise<{ url: string }> {
      const organizer = await requireOrganizer(currentUser.id);
      assertVerified(organizer);
      const row = await repository.findByOrganizerId(organizer.organizerId);
      if (!row) {
        throw new ConflictError(
          "ONBOARDING_NOT_STARTED",
          "You have no Stripe account to replace",
        );
      }

      await refuseWhilePaymentsInFlight(organizer.organizerId);

      // Stripe first: if closing fails nothing changed. If the row update fails afterwards, the
      // account.closed webhook sets closed_at, so the two still agree.
      await withStripe("account close", () =>
        gateway.closeAccount(row.stripeAccountId),
      );
      await repository.markClosed(row.id);

      const next = await createAccountFor(organizer);
      return onboardingUrl(next.stripeAccountId);
    },

    /** The organizer's own account, or null when they have not started. */
    async getMyAccount(
      currentUser: Pick<CurrentUser, "id">,
    ): Promise<PayoutAccountDto | null> {
      const organizer = await requireOrganizer(currentUser.id);
      const row = await repository.findByOrganizerId(organizer.organizerId);
      return row ? toPayoutAccountDto(row) : null;
    },

    /** Re-reads Stripe (after the return page, or a "refresh" click) and returns the fresh state. */
    async syncMyAccount(
      currentUser: Pick<CurrentUser, "id">,
    ): Promise<PayoutAccountDto | null> {
      const organizer = await requireOrganizer(currentUser.id);
      const row = await repository.findByOrganizerId(organizer.organizerId);
      if (!row) return null;
      const fresh = await syncRow(row);
      // Closed on Stripe's side (not by us): no open account is left, like before connecting.
      return fresh.closedAt ? null : toPayoutAccountDto(fresh);
    },

    /**
     * The same sync, started by a Stripe event (no session). An account we do not know is ignored:
     * returns false, so the webhook can still answer 200 and Stripe does not retry.
     */
    async syncByStripeAccountId(stripeAccountId: string): Promise<boolean> {
      const row = await repository.findByStripeAccountId(stripeAccountId);
      if (!row) return false;
      await syncRow(row);
      return true;
    },

    /** A short-lived URL to the organizer's own Stripe dashboard. */
    async openDashboard(
      currentUser: Pick<CurrentUser, "id">,
    ): Promise<{ url: string }> {
      const organizer = await requireOrganizer(currentUser.id);
      const row = await repository.findByOrganizerId(organizer.organizerId);
      if (!row) {
        throw new ConflictError(
          "ONBOARDING_NOT_STARTED",
          "Connect your Stripe account first",
        );
      }

      // The row can be stale (the webhook may be late): check Stripe before refusing.
      const fresh = await syncRow(row);
      if (!fresh.detailsSubmitted) {
        throw new ConflictError(
          "ONBOARDING_INCOMPLETE",
          "Finish setting up your Stripe account first",
        );
      }

      const url = await withStripe("dashboard link", () =>
        gateway.createDashboardLink(
          fresh.stripeAccountId,
          payoutPageUrl("refresh"),
        ),
      );
      return { url };
    },

    /** Every verified organizer with their account state. The permission is PAYMENT_VIEW_ALL. */
    async listForAdmin(): Promise<AdminPayoutAccountDto[]> {
      const rows = await repository.listForAdmin();
      return rows.map(toAdminPayoutAccountDto);
    },
  };
}

export type PayoutAccountService = ReturnType<
  typeof createPayoutAccountService
>;

export const payoutAccountService = createPayoutAccountService({
  payoutAccountRepository,
  gateway: stripeConnectGateway,
  appUrl: env.APP_URL,
});
