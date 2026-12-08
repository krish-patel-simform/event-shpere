"use client";

import { useMutation } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { calendarApiService } from "../api/calendar-api.service";
import type { ConnectUrlDto } from "../schemas/calendar.schemas";
import { goToGoogle } from "../utils/go-to-google";

/**
 * Starts connecting (POST /google/connect) and then goes to Google's consent page. When the person
 * comes back, the callback has already saved the connection, so nothing here needs refreshing.
 * The mutation stays "successful" while the browser is leaving, so the button keeps showing it is busy.
 */
export function useConnectGoogleCalendar() {
  return useMutation<ConnectUrlDto, ApiError>({
    mutationFn: () => calendarApiService.startConnect(),
    onSuccess: ({ url }) => goToGoogle(url),
  });
}
