// Server-only entry of the payment-history feature: what route handlers import.
import "server-only";

export { paymentHistoryService } from "./payment-history.service";
export type { PaymentHistoryService } from "./payment-history.service";
