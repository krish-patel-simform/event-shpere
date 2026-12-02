// Server-only entry of the platform-revenue feature: what route handlers import.
import "server-only";

export { revenueService } from "./revenue.service";
export type { RevenueService } from "./revenue.service";
export { revenueStripeService } from "./revenue-stripe.service";
export type { RevenueStripeService } from "./revenue-stripe.service";
