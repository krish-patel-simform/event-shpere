import type { PaymentHistoryQuery } from "../schemas/payment-history.schemas";

/** One place for the keys of this feature's server data. */
export const paymentHistoryQueryKeys = {
  all: ["payment-history"] as const,
  /** One page of the list. The whole query is in the key: a new filter or page is a new read. */
  list: (query: PaymentHistoryQuery) =>
    ["payment-history", "list", query] as const,
  receipt: (id: string) => ["payment-history", "receipt", id] as const,
};
