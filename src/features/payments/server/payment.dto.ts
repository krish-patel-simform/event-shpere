import "server-only";
import type {
  CurrentPlatformFeeDto,
  PlatformFeeDto,
  PlatformFeeStatus,
} from "../schemas/platform-fee.schemas";
import type { PlatformFeeRow } from "./payment.repository";

/** The public view of a fee: amount, currency and start only. No id, no creator, no status. */
export function toCurrentPlatformFeeDto(
  row: PlatformFeeRow,
): CurrentPlatformFeeDto {
  return {
    currency: row.currency,
    feeAmount: row.feeAmount,
    effectiveFrom: row.effectiveFrom.toISOString(),
  };
}

/** Picks fields one by one, so no column added to the table later leaves by accident. */
export function toPlatformFeeDto(
  row: PlatformFeeRow,
  status: PlatformFeeStatus,
): PlatformFeeDto {
  return {
    id: row.id,
    currency: row.currency,
    feeAmount: row.feeAmount,
    effectiveFrom: row.effectiveFrom.toISOString(),
    status,
    createdAt: row.createdAt.toISOString(),
    createdByName: row.createdByName,
  };
}
