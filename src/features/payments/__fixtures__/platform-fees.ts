import type {
  PlatformFeeDto,
  PlatformFeeListDto,
} from "../schemas/platform-fee.schemas";

// A fee history like the design's: ₹60 scheduled, ₹50 in force, ₹40 and ₹0 replaced. Times are
// UTC; the screen shows them in IST (+5:30).

export const scheduledFee: PlatformFeeDto = {
  id: "11111111-1111-4111-8111-111111111111",
  currency: "INR",
  feeAmount: 6000,
  effectiveFrom: "2099-01-01T00:00:00.000Z",
  status: "scheduled",
  createdAt: "2026-11-23T06:12:00.000Z",
  createdByName: "Admin User",
};

export const currentFee: PlatformFeeDto = {
  id: "22222222-2222-4222-8222-222222222222",
  currency: "INR",
  feeAmount: 5000,
  effectiveFrom: "2026-08-31T18:30:00.000Z",
  status: "current",
  createdAt: "2026-08-28T10:40:00.000Z",
  createdByName: "Admin User",
};

export const pastFee: PlatformFeeDto = {
  id: "33333333-3333-4333-8333-333333333333",
  currency: "INR",
  feeAmount: 4000,
  effectiveFrom: "2026-06-30T18:30:00.000Z",
  status: "past",
  createdAt: "2026-06-25T04:33:00.000Z",
  createdByName: "Admin User",
};

export const switchedOffFee: PlatformFeeDto = {
  id: "44444444-4444-4444-8444-444444444444",
  currency: "INR",
  feeAmount: 0,
  effectiveFrom: "2026-05-31T18:30:00.000Z",
  status: "past",
  createdAt: "2026-05-20T04:00:00.000Z",
  createdByName: null,
};

export const FULL_HISTORY: PlatformFeeListDto = {
  current: currentFee,
  history: [scheduledFee, currentFee, pastFee, switchedOffFee],
};

export const NO_FEE_YET: PlatformFeeListDto = { current: null, history: [] };

export const ONLY_CURRENT: PlatformFeeListDto = {
  current: currentFee,
  history: [currentFee],
};
