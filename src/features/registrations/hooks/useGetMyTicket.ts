"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { registrationApiService } from "../api/registration-api.service";
import type { MyTicketDto } from "../schemas/registrations.schemas";
import { registrationQueryKeys } from "./registration-cache";

/**
 * ONE ticket of the signed-in user (route GET /me/registrations/[eventId]): the page of a single
 * ticket. It is its own query, so it shows the skeleton until its own answer arrives, never
 * another ticket's data.
 */
export function useGetMyTicket(eventId: string) {
  return useQuery<MyTicketDto, ApiError>({
    queryKey: registrationQueryKeys.ticket(eventId),
    queryFn: () => registrationApiService.getMyTicket(eventId),
  });
}
