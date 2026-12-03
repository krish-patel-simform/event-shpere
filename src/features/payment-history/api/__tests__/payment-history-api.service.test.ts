import {
  apiRequest,
  apiRequestPage,
} from "../../../../core/api-client/base-api.service";
import {
  paymentHistoryMetaSchema,
  paymentHistoryResponseSchema,
  type PaymentHistoryQuery,
} from "../../schemas/payment-history.schemas";
import { receiptResponseSchema } from "../../schemas/receipt.schemas";
import { paymentHistoryApiService } from "../payment-history-api.service";

jest.mock("../../../../core/api-client/base-api.service", () => ({
  apiRequest: jest.fn(),
  apiRequestPage: jest.fn(),
}));

beforeEach(() => jest.clearAllMocks());

const query = (
  over: Partial<PaymentHistoryQuery> = {},
): PaymentHistoryQuery => ({
  page: 1,
  pageSize: 10,
  activity: "all",
  status: "all",
  item: "all",
  period: "12_months",
  ...over,
});

describe("paymentHistoryApiService.listMyHistory", () => {
  it("reads the buyer's history and parses both the lines and the meta", () => {
    paymentHistoryApiService.listMyHistory(query());

    expect(apiRequestPage).toHaveBeenCalledWith(
      {
        method: "GET",
        url: "/me/payment-history",
        params: {
          page: 1,
          pageSize: 10,
          search: undefined,
          activity: "all",
          status: "all",
          item: "all",
          period: "12_months",
          from: undefined,
          to: undefined,
        },
      },
      paymentHistoryResponseSchema,
      paymentHistoryMetaSchema,
    );
  });

  it("sends the filters, and an empty search is left out", () => {
    paymentHistoryApiService.listMyHistory(
      query({
        page: 2,
        pageSize: 25,
        search: "",
        activity: "refunds",
        status: "failed",
        item: "session_seat",
      }),
    );

    expect(apiRequestPage).toHaveBeenCalledWith(
      expect.objectContaining({
        params: expect.objectContaining({
          page: 2,
          pageSize: 25,
          search: undefined,
          activity: "refunds",
          status: "failed",
          item: "session_seat",
        }),
      }),
      paymentHistoryResponseSchema,
      paymentHistoryMetaSchema,
    );
  });

  it("sends the custom dates only with the custom period", () => {
    paymentHistoryApiService.listMyHistory(
      query({ period: "30_days", from: "2026-11-01", to: "2026-11-30" }),
    );
    expect(apiRequestPage).toHaveBeenLastCalledWith(
      expect.objectContaining({
        params: expect.objectContaining({ from: undefined, to: undefined }),
      }),
      paymentHistoryResponseSchema,
      paymentHistoryMetaSchema,
    );

    paymentHistoryApiService.listMyHistory(
      query({ period: "custom", from: "2026-11-01", to: "2026-11-30" }),
    );
    expect(apiRequestPage).toHaveBeenLastCalledWith(
      expect.objectContaining({
        params: expect.objectContaining({
          period: "custom",
          from: "2026-11-01",
          to: "2026-11-30",
        }),
      }),
      paymentHistoryResponseSchema,
      paymentHistoryMetaSchema,
    );
  });

  it("never sends a user id", () => {
    paymentHistoryApiService.listMyHistory(query());
    expect(
      JSON.stringify(jest.mocked(apiRequestPage).mock.calls[0][0]),
    ).not.toMatch(/user/i);
  });
});

describe("paymentHistoryApiService.getMyReceipt", () => {
  it("reads one receipt by its number and parses the answer", () => {
    const id = "00000000-0000-4000-8000-000000001482";

    paymentHistoryApiService.getMyReceipt(id);

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "GET", url: `/me/receipts/${id}` },
      receiptResponseSchema,
    );
  });
});
