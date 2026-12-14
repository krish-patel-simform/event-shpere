"use client";

import { useQuery } from "@tanstack/react-query";
import { adminDashboardApiService } from "../api/admin-dashboard-api.service";
import type { AdminKpisRequest } from "../schemas/admin-dashboard.schemas";
import { adminDashboardQueryKeys } from "./admin-dashboard-query-keys";

/**
 * Gets every KPI card in one request. A new period is a new query: it is `isPending` until its
 * own numbers arrive, so the cards show the skeleton and never the numbers of the previous period
 * (no `placeholderData` on purpose).
 */
export function useGetAdminKpis(params: AdminKpisRequest = {}) {
  return useQuery({
    queryKey: adminDashboardQueryKeys.kpis(params.periodDays),
    queryFn: () => adminDashboardApiService.getKpis(params),
  });
}
