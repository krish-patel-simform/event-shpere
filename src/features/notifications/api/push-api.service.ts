// Calls to the push devices API, built on the shared axios instance. React Query hooks (../hooks)
// wrap these; components use the hooks. Every answer is parsed with the same Zod schema the server
// responds with, and the body is checked BEFORE it is sent. No request sends a user id: "me" is
// always the login (httpOnly cookie).
import { apiRequest } from "../../../core/api-client/base-api.service";
import { PUSH_SUBSCRIPTIONS_URL } from "../../../core/pwa/push-device";
import {
  pushDeviceSchema,
  pushStatusSchema,
  pushSubscribeBody,
  type PushDeviceDto,
  type PushStatusDto,
  type PushSubscribeBody,
} from "../schemas/push-subscription.schema";

export const pushApiService = {
  /** Whether push works on this server, and the person's devices. */
  getStatus(): Promise<PushStatusDto> {
    return apiRequest(
      { method: "GET", url: PUSH_SUBSCRIPTIONS_URL },
      pushStatusSchema,
    );
  },

  /**
   * Saves this browser as a push device (the address and keys the browser gave). Subscribing the
   * same browser again answers the same device. 503 PUSH_NOT_CONFIGURED when the server has no
   * VAPID keys.
   */
  subscribe(body: PushSubscribeBody): Promise<PushDeviceDto> {
    return apiRequest(
      {
        method: "POST",
        url: PUSH_SUBSCRIPTIONS_URL,
        data: pushSubscribeBody.parse(body),
      },
      pushDeviceSchema,
    );
  },

  /** Removes one of the person's own devices. Someone else's id is a 404. */
  remove(id: string): Promise<void> {
    return apiRequest({
      method: "DELETE",
      url: `${PUSH_SUBSCRIPTIONS_URL}/${encodeURIComponent(id)}`,
    });
  },
};
