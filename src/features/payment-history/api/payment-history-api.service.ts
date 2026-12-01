// Calls to the payment-history API, built on the shared axios instance. React Query hooks
// (../hooks) wrap these; components use the hooks. No request sends a user id: "me" is always the
// login (httpOnly cookie).
import {
  apiRequest,
  apiRequestPage,
} from "../../../core/api-client/base-api.service";
import {
  paymentHistoryMetaSchema,
  paymentHistoryResponseSchema,
  type PaymentHistoryLineDto,
  type PaymentHistoryMeta,
  type PaymentHistoryQuery,
} from "../schemas/payment-history.schemas";
import {
  receiptResponseSchema,
  type ReceiptDto,
} from "../schemas/receipt.schemas";

const HISTORY_URL = "/me/payment-history";
const RECEIPTS_URL = "/me/receipts";

export const paymentHistoryApiService = {
  /**
   * One page of the buyer's payments and refunds with the figures of the last 12 months and the
   * payments still waiting. Only what is set goes into the URL: an empty search is left out, and
   * the custom dates only travel with the custom period.
   */
  listMyHistory(
    query: PaymentHistoryQuery,
  ): Promise<{ items: PaymentHistoryLineDto[]; meta: PaymentHistoryMeta }> {
    const custom = query.period === "custom";
    return apiRequestPage(
      {
        method: "GET",
        url: HISTORY_URL,
        params: {
          page: query.page,
          pageSize: query.pageSize,
          search: query.search || undefined,
          activity: query.activity,
          status: query.status,
          item: query.item,
          period: query.period,
          from: custom ? query.from || undefined : undefined,
          to: custom ? query.to || undefined : undefined,
        },
      },
      paymentHistoryResponseSchema,
      paymentHistoryMetaSchema,
    );
  },

  /** One receipt by its number (a payment's or a refund's id). 404 for anything not the buyer's. */
  getMyReceipt(id: string): Promise<ReceiptDto> {
    return apiRequest(
      { method: "GET", url: `${RECEIPTS_URL}/${id}` },
      receiptResponseSchema,
    );
  },
};
