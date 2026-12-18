import "server-only";
import type { PushDeviceDto } from "../schemas/push-subscription.schema";
import { pushDeviceLabel } from "../utils/push-device-label";
import type { PushDeviceRow } from "./push-subscription.repository";

/**
 * A device as the settings card needs it: an id to remove it by, a readable name, two times. The
 * row it comes from does not even hold the address or the keys (see the repository).
 */
export function toPushDeviceDto(row: PushDeviceRow): PushDeviceDto {
  return {
    id: row.id,
    label: pushDeviceLabel(row.userAgent),
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
  };
}
