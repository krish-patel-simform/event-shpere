"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { pushApiService } from "../api/push-api.service";
import type { PushStatusDto } from "../schemas/push-subscription.schema";
import { pushQueryKeys } from "./push-cache";

/** Whether push works on this server and the person's devices (route GET /me/push-subscriptions). */
export function useGetPushStatus() {
  return useQuery<PushStatusDto, ApiError>({
    queryKey: pushQueryKeys.status,
    queryFn: () => pushApiService.getStatus(),
  });
}
