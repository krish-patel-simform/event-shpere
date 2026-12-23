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

/** A whole history, newest first. The server pages it: see `pageOfFees`. */
export const FULL_HISTORY: readonly PlatformFeeDto[] = [
  scheduledFee,
  currentFee,
  pastFee,
  switchedOffFee,
];

/**
 * What the server answers for one page of `history` (newest first): that page's rows, the total,
 * the fee in force and the next scheduled change (the earliest scheduled row), as in the real API.
 */
export function pageOfFees(
  history: readonly PlatformFeeDto[],
  query: { page: number; pageSize: number },
): PlatformFeeListDto {
  const { page, pageSize } = query;
  const scheduled = history
    .filter((fee) => fee.status === "scheduled")
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  return {
    items: history.slice((page - 1) * pageSize, page * pageSize),
    meta: {
      page,
      pageSize,
      total: history.length,
      current: history.find((fee) => fee.status === "current") ?? null,
      next: scheduled[0] ?? null,
    },
  };
}

/**
 * A long history, newest first: the scheduled change, the fee in force, then `pastCount` replaced
 * fees ($1.00, $2.00 ... counted up from the oldest so each row is easy to tell apart).
 */
export function longHistory(pastCount: number): readonly PlatformFeeDto[] {
  const past: PlatformFeeDto[] = Array.from(
    { length: pastCount },
    (_, index) => ({
      id: `55555555-5555-4555-8555-${String(index).padStart(12, "0")}`,
      currency: "INR",
      feeAmount: (pastCount - index) * 100,
      effectiveFrom: new Date(
        Date.UTC(2025, 0, pastCount - index),
      ).toISOString(),
      status: "past",
      createdAt: new Date(Date.UTC(2024, 11, pastCount - index)).toISOString(),
      createdByName: "Admin User",
    }),
  );
  return [scheduledFee, currentFee, ...past];
}

export const NO_FEE_YET: readonly PlatformFeeDto[] = [];

export const ONLY_CURRENT: readonly PlatformFeeDto[] = [currentFee];
