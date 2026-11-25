import {
  ServiceUnavailableError,
  ValidationError,
} from "../../../../core/http/errors";
import {
  createStripeConnectWebhookService,
  type StripeConnectWebhookDeps,
} from "../stripe-connect-webhook.service";

jest.mock("server-only", () => ({}));
jest.mock("../stripe-connect.gateway", () => ({}));
jest.mock("../payout-account.service", () => ({}));
jest.mock("../stripe-webhook-event.repository", () => ({}));
jest.mock("../../../../config/env", () => ({
  env: { STRIPE_CONNECT_WEBHOOK_SECRET: "whsec_test" },
}));

const RAW = '{"id":"evt_1"}';
const SIGNATURE = "t=1,v1=abc";

function setup(options: { secret?: string | undefined } = {}) {
  const webhookEventRepository = {
    hasProcessed: jest.fn().mockResolvedValue(false),
    record: jest.fn().mockResolvedValue(undefined),
  };
  const payoutAccountService = {
    syncByStripeAccountId: jest.fn().mockResolvedValue(true),
  };
  const gateway = {
    verifyNotification: jest.fn().mockReturnValue({
      id: "evt_1",
      type: "v2.core.account[requirements].updated",
      relatedObjectId: "acct_123",
    }),
  };
  const service = createStripeConnectWebhookService({
    webhookEventRepository,
    payoutAccountService,
    gateway,
    secret: "secret" in options ? options.secret : "whsec_test",
  } satisfies StripeConnectWebhookDeps);
  return { service, webhookEventRepository, payoutAccountService, gateway };
}

describe("stripe connect webhook: handle", () => {
  it("syncs the account named by the event, then records the event", async () => {
    const { service, webhookEventRepository, payoutAccountService, gateway } =
      setup();

    const outcome = await service.handle(RAW, SIGNATURE);

    expect(outcome).toBe("processed");
    expect(gateway.verifyNotification).toHaveBeenCalledWith(
      RAW,
      SIGNATURE,
      "whsec_test",
    );
    expect(payoutAccountService.syncByStripeAccountId).toHaveBeenCalledWith(
      "acct_123",
    );
    expect(webhookEventRepository.record).toHaveBeenCalledWith(
      "evt_1",
      "v2.core.account[requirements].updated",
    );
  });

  it.each([
    "v2.core.account.updated",
    "v2.core.account.closed",
    "v2.core.account[configuration.recipient].capability_status_updated",
    "v2.core.account[configuration.recipient].updated",
    "v2.core.account[requirements].updated",
  ])("handles %s", async (type) => {
    const { service, payoutAccountService, gateway } = setup();
    gateway.verifyNotification.mockReturnValue({
      id: "evt_2",
      type,
      relatedObjectId: "acct_123",
    });

    expect(await service.handle(RAW, SIGNATURE)).toBe("processed");
    expect(payoutAccountService.syncByStripeAccountId).toHaveBeenCalledTimes(1);
  });

  it("refuses a wrong signature with 400 and touches nothing", async () => {
    const { service, webhookEventRepository, payoutAccountService, gateway } =
      setup();
    gateway.verifyNotification.mockImplementation(() => {
      throw new Error("No signatures found matching the expected signature");
    });

    const failure = service.handle(RAW, SIGNATURE);

    await expect(failure).rejects.toBeInstanceOf(ValidationError);
    await expect(failure).rejects.toMatchObject({
      message: "Invalid webhook signature",
    });
    expect(webhookEventRepository.hasProcessed).not.toHaveBeenCalled();
    expect(payoutAccountService.syncByStripeAccountId).not.toHaveBeenCalled();
    expect(webhookEventRepository.record).not.toHaveBeenCalled();
  });

  it("skips an event it already processed", async () => {
    const { service, webhookEventRepository, payoutAccountService } = setup();
    webhookEventRepository.hasProcessed.mockResolvedValue(true);

    expect(await service.handle(RAW, SIGNATURE)).toBe("duplicate");
    expect(payoutAccountService.syncByStripeAccountId).not.toHaveBeenCalled();
    expect(webhookEventRepository.record).not.toHaveBeenCalled();
  });

  it("ignores an event type it does not handle", async () => {
    const { service, payoutAccountService, gateway } = setup();
    gateway.verifyNotification.mockReturnValue({
      id: "evt_3",
      type: "v2.core.account.created",
      relatedObjectId: "acct_123",
    });

    expect(await service.handle(RAW, SIGNATURE)).toBe("ignored");
    expect(payoutAccountService.syncByStripeAccountId).not.toHaveBeenCalled();
  });

  it("ignores an account event that points at no object", async () => {
    const { service, payoutAccountService, gateway } = setup();
    gateway.verifyNotification.mockReturnValue({
      id: "evt_4",
      type: "v2.core.account.updated",
      relatedObjectId: null,
    });

    expect(await service.handle(RAW, SIGNATURE)).toBe("ignored");
    expect(payoutAccountService.syncByStripeAccountId).not.toHaveBeenCalled();
  });

  it("still answers success for an account we do not know", async () => {
    const { service, payoutAccountService } = setup();
    payoutAccountService.syncByStripeAccountId.mockResolvedValue(false);

    expect(await service.handle(RAW, SIGNATURE)).toBe("processed");
  });

  it("lets a failure bubble up and does NOT record the event, so Stripe's retry is processed", async () => {
    const { service, webhookEventRepository, payoutAccountService } = setup();
    payoutAccountService.syncByStripeAccountId.mockRejectedValue(
      new ServiceUnavailableError("STRIPE_UNAVAILABLE", "Try again"),
    );

    await expect(service.handle(RAW, SIGNATURE)).rejects.toBeInstanceOf(
      ServiceUnavailableError,
    );
    expect(webhookEventRepository.record).not.toHaveBeenCalled();
  });

  it("answers 503 when the signing secret is not configured", async () => {
    const { service, gateway } = setup({ secret: undefined });

    await expect(service.handle(RAW, SIGNATURE)).rejects.toMatchObject({
      code: "WEBHOOK_NOT_CONFIGURED",
    });
    expect(gateway.verifyNotification).not.toHaveBeenCalled();
  });
});
