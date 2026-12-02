// Client-safe public API of the platform-revenue feature (the admin's money). Never export anything
// from ./server here (there is none yet: the screens run on sample data).
export { MoneyFlowView } from "./components/MoneyFlowView";
export { RevenueOverviewScreen } from "./components/RevenueOverviewScreen";
export { RevenuePayoutsScreen } from "./components/RevenuePayoutsScreen";
export { RevenueTransactionsScreen } from "./components/RevenueTransactionsScreen";
export { REVENUE_ROUTES } from "./routes";
