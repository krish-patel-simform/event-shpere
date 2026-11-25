import "server-only";

import type Stripe from "stripe";
import { stripe } from "./stripe.client";

/** Without `include`, Stripe leaves these parts out of the response. */
const ACCOUNT_INCLUDE = ["configuration.recipient", "requirements"] as const;

export type StripeAccount = Stripe.V2.Core.Account;

type CreateRecipientAccountInput = {
  organizerId: string;
  email: string;
  displayName: string;
  /** Same key on a retry = Stripe returns the first account, not a second one. */
  idempotencyKey: string;
};

/**
 * Recipient-only Express account: the organizer only RECEIVES transfers (destination charges),
 * they never charge anyone themselves. Responsibilities:
 * - fees_collector "application": the platform pays Stripe's fees (for destination charges Stripe
 *   bills the platform whatever this says).
 * - losses_collector "application": the platform carries the losses. Stripe REQUIRES this for a
 *   recipient-only account ("can only be application for this set of configurations"), and it is
 *   refused until the platform profile (Dashboard → Settings → Connect → Platform profile) says
 *   the platform collects the money and acknowledges the negative balance liability.
 * The legal name and address are collected on Stripe's hosted onboarding, not prefilled here.
 */
export async function createRecipientAccount(
  input: CreateRecipientAccountInput,
): Promise<StripeAccount> {
  return stripe.v2.core.accounts.create(
    {
      contact_email: input.email,
      display_name: input.displayName,
      dashboard: "express",
      identity: { country: "us" },
      defaults: {
        responsibilities: {
          fees_collector: "application",
          losses_collector: "application",
        },
      },
      configuration: {
        recipient: {
          capabilities: {
            stripe_balance: { stripe_transfers: { requested: true } },
          },
        },
      },
      // Lets a webhook or a support lookup find the organizer from the Stripe side.
      metadata: { organizer_id: input.organizerId },
      include: [...ACCOUNT_INCLUDE],
    },
    { idempotencyKey: input.idempotencyKey },
  );
}

/** A single-use, short-lived URL to Stripe's hosted onboarding. Never store it. */
export async function createOnboardingLink(
  accountId: string,
  urls: { returnUrl: string; refreshUrl: string },
): Promise<string> {
  const link = await stripe.v2.core.accountLinks.create({
    account: accountId,
    use_case: {
      type: "account_onboarding",
      account_onboarding: {
        refresh_url: urls.refreshUrl,
        return_url: urls.returnUrl,
      },
    },
  });
  return link.url;
}

export async function retrieveAccount(
  accountId: string,
): Promise<StripeAccount> {
  return stripe.v2.core.accounts.retrieve(accountId, {
    include: [...ACCOUNT_INCLUDE],
  });
}

/** A short-lived URL to the organizer's Stripe dashboard (payouts, balance). */
export async function createDashboardLink(
  accountId: string,
  refreshUrl: string,
): Promise<string> {
  const link = await stripe.v2.core.accountLinks.create({
    account: accountId,
    use_case: {
      type: "account_dashboard",
      account_dashboard: { refresh_url: refreshUrl },
    },
  });
  return link.url;
}

/** What the webhook needs from a verified v2 event: who it is, what happened, and to what. */
export type VerifiedNotification = {
  id: string;
  type: string;
  /** The object the event is about (for account events: the acct_... id). Null if none. */
  relatedObjectId: string | null;
};

/**
 * Checks the Stripe-Signature of a webhook against the RAW body and returns the event. Throws when
 * the signature is wrong or too old: the caller answers 400. Thin events carry only a reference,
 * never the data: the caller must read the current state from Stripe.
 */
export function verifyNotification(
  rawBody: string,
  signature: string,
  secret: string,
): VerifiedNotification {
  const notification = stripe.parseEventNotification(
    rawBody,
    signature,
    secret,
  );
  // Only some event types point at an object (the account events do), and a few point at a
  // singleton that has no id: for those there is nothing to look up.
  const related =
    "related_object" in notification ? notification.related_object : null;
  return {
    id: notification.id,
    type: notification.type,
    relatedObjectId:
      related && "id" in related && typeof related.id === "string"
        ? related.id
        : null,
  };
}

/**
 * Closes the account on Stripe for good: this is what "replace" does (closed_at). A disconnect is
 * only a pause in our database and never reaches Stripe.
 *
 * Stripe refuses a close unless the request lists EVERY configuration applied to the account
 * ("You must correctly specify the applied configurations on the account"). They are read from
 * the account itself, so this keeps working if a configuration is ever added.
 */
export async function closeAccount(accountId: string): Promise<void> {
  const account = await stripe.v2.core.accounts.retrieve(accountId);
  await stripe.v2.core.accounts.close(accountId, {
    applied_configurations: account.applied_configurations,
  });
}
