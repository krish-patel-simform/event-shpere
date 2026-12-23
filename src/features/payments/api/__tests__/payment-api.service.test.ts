import {
  apiRequest,
  apiRequestPage,
} from "../../../../core/api-client/base-api.service";
import {
  paymentIntentResponseSchema,
  paymentStatusResponseSchema,
} from "../../schemas/payment-checkout.schemas";
import {
  createPlatformFeeResponseSchema,
  currentPlatformFeeResponseSchema,
  platformFeeListMetaSchema,
  platformFeeListResponseSchema,
} from "../../schemas/platform-fee.schemas";
import {
  myPayoutAccountResponseSchema,
  payoutAccountListResponseSchema,
  stripeLinkResponseSchema,
} from "../../schemas/stripe-payout-account.schema";
import {
  completeSetupResponseSchema,
  savedCardListResponseSchema,
  setupIntentResponseSchema,
} from "../../schemas/payment-method.schema";
import { paymentApiService } from "../payment-api.service";

jest.mock("../../../../core/api-client/base-api.service", () => ({
  apiRequest: jest.fn(),
  apiRequestPage: jest.fn(),
}));

beforeEach(() => jest.clearAllMocks());

describe("paymentApiService: current platform fee", () => {
  it("getCurrentPlatformFee reads the public fee route and parses the answer", () => {
    paymentApiService.getCurrentPlatformFee();

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "GET", url: "/platform-fee" },
      currentPlatformFeeResponseSchema,
    );
  });
});

describe("paymentApiService: admin payout accounts", () => {
  it("listPayoutAccountsForAdmin reads every verified organizer and parses the list", () => {
    paymentApiService.listPayoutAccountsForAdmin();

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "GET", url: "/admin/payout-accounts" },
      payoutAccountListResponseSchema,
    );
  });
});

describe("paymentApiService: my payout account", () => {
  const URL = "/me/payout-account";

  it.each([
    ["getMyPayoutAccount", "GET", URL, myPayoutAccountResponseSchema],
    ["startPayoutOnboarding", "POST", URL, stripeLinkResponseSchema],
    [
      "syncMyPayoutAccount",
      "POST",
      `${URL}/sync`,
      myPayoutAccountResponseSchema,
    ],
    [
      "createPayoutDashboardLink",
      "POST",
      `${URL}/dashboard-link`,
      stripeLinkResponseSchema,
    ],
    ["disconnectMyPayoutAccount", "DELETE", URL, myPayoutAccountResponseSchema],
    [
      "reconnectMyPayoutAccount",
      "POST",
      `${URL}/reconnect`,
      myPayoutAccountResponseSchema,
    ],
    [
      "replaceMyPayoutAccount",
      "POST",
      `${URL}/replace`,
      stripeLinkResponseSchema,
    ],
  ] as const)(
    "%s calls %s %s and parses the answer",
    (method, verb, url, schema) => {
      paymentApiService[method]();

      expect(apiRequest).toHaveBeenCalledWith({ method: verb, url }, schema);
    },
  );
});

describe("paymentApiService", () => {
  it("listPlatformFees asks for one page, and parses the rows and the meta with the fee in force", () => {
    paymentApiService.listPlatformFees({ page: 2, pageSize: 10 });

    expect(apiRequestPage).toHaveBeenCalledWith(
      {
        method: "GET",
        url: "/admin/platform-fee",
        params: { page: 2, pageSize: 10 },
      },
      platformFeeListResponseSchema,
      platformFeeListMetaSchema,
    );
  });

  it("createPlatformFee posts the body as it is and parses the new row", () => {
    const body = {
      feeAmount: 6000,
      effectiveFrom: "2099-01-01T00:00:00+05:30",
    };

    paymentApiService.createPlatformFee(body);

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "POST", url: "/admin/platform-fee", data: body },
      createPlatformFeeResponseSchema,
    );
  });

  it("cancelScheduledPlatformFee deletes one fee by id and expects no body", () => {
    paymentApiService.cancelScheduledPlatformFee(
      "11111111-1111-4111-8111-111111111111",
    );

    expect(apiRequest).toHaveBeenCalledWith({
      method: "DELETE",
      url: "/admin/platform-fee/11111111-1111-4111-8111-111111111111",
    });
  });
});

describe("paymentApiService: saved cards", () => {
  it("listSavedCards reads the user's cards and parses the list", () => {
    paymentApiService.listSavedCards();

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "GET", url: "/me/payment-methods" },
      savedCardListResponseSchema,
    );
  });

  it("startAddingCard asks for a SetupIntent and parses the client secret", () => {
    paymentApiService.startAddingCard();

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "POST", url: "/me/payment-methods/setup" },
      setupIntentResponseSchema,
    );
  });

  it("completeAddingCard sends the finished setup id and parses the outcome", () => {
    paymentApiService.completeAddingCard("seti_abc123");

    expect(apiRequest).toHaveBeenCalledWith(
      {
        method: "POST",
        url: "/me/payment-methods/setup/complete",
        data: { setupIntentId: "seti_abc123" },
      },
      completeSetupResponseSchema,
    );
  });

  it("removeSavedCard deletes that one card (no body to parse)", () => {
    paymentApiService.removeSavedCard("pm_abc123");

    expect(apiRequest).toHaveBeenCalledWith({
      method: "DELETE",
      url: "/me/payment-methods/pm_abc123",
    });
  });
});

describe("paymentApiService: paying for a registration", () => {
  const PAYMENT_ID = "00000000-0000-4000-8000-0000000000b1";

  it("getMyPayment reads that payment and parses its status", () => {
    paymentApiService.getMyPayment(PAYMENT_ID);

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "GET", url: `/me/payments/${PAYMENT_ID}` },
      paymentStatusResponseSchema,
    );
  });

  it("createPaymentIntent asks for the key of that payment, with no body, and parses it", () => {
    paymentApiService.createPaymentIntent(PAYMENT_ID);

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "POST", url: `/me/payments/${PAYMENT_ID}/intent` },
      paymentIntentResponseSchema,
    );
  });

  it("syncMyPayment asks the server to ask Stripe, with no body, and parses the payment's status", () => {
    paymentApiService.syncMyPayment(PAYMENT_ID);

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "POST", url: `/me/payments/${PAYMENT_ID}/sync` },
      paymentStatusResponseSchema,
    );
  });
});
