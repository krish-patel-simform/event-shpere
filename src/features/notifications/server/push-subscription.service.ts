import "server-only";
import type { CurrentUser } from "../../../core/auth/server/auth-session";
// Direct file imports: the core/http barrel also pulls in the route wrapper and cookies.
import {
  NotFoundError,
  ServiceUnavailableError,
} from "../../../core/http/errors";
import type {
  PushDeviceDto,
  PushStatusDto,
  PushSubscribeBody,
} from "../schemas/push-subscription.schema";
import { toPushDeviceDto } from "./push-subscription.dto";
import {
  pushSubscriptionRepository,
  type PushSubscriptionRepository,
} from "./push-subscription.repository";
import { webPushGateway } from "./web-push.gateway";

/** Who is asking: the signed-in user from the access token. */
export type PushActor = Pick<CurrentUser, "id">;

/** The longest user agent kept: it is only a hint to name the device. */
const USER_AGENT_MAX_LENGTH = 255;

/**
 * The only repository methods the device API may use. The methods that read a device's address and
 * keys (for sending) are deliberately not in this list: this service cannot reach them.
 */
export type PushDeviceRepository = Pick<
  PushSubscriptionRepository,
  "upsertByEndpoint" | "findActiveByUser" | "deleteOwn"
>;

export type PushSubscriptionServiceDeps = {
  repository: PushDeviceRepository;
  /** Whether this server has its VAPID keys. */
  isPushConfigured: () => boolean;
};

/**
 * The devices of the signed-in person that receive push. Every method works on the caller's own
 * rows: the user id comes from the login and goes into every query, so there is no way to list or
 * remove someone else's device. The address and the keys go in and are never given back.
 */
export function createPushSubscriptionService(
  deps: PushSubscriptionServiceDeps,
) {
  const { repository, isPushConfigured } = deps;

  return {
    /**
     * What the settings card needs in one answer: whether push can work on this server at all, and
     * the person's devices. When push is not configured the devices are not even read.
     */
    async status(actor: PushActor): Promise<PushStatusDto> {
      if (!isPushConfigured()) return { configured: false, devices: [] };
      const rows = await repository.findActiveByUser(actor.id);
      return { configured: true, devices: rows.map(toPushDeviceDto) };
    },

    /**
     * Saves the browser the person is using as a push device. Safe to repeat: the same browser
     * subscribing twice is ONE device (found by its address), so a double click or a page reload
     * never doubles the notifications. If the address was another person's (someone else signed in
     * on the same browser), it now belongs to this person: a browser belongs to whoever uses it.
     * 503 PUSH_NOT_CONFIGURED when the server has no VAPID keys: nothing could be sent anyway.
     */
    async subscribe(
      body: PushSubscribeBody,
      userAgent: string | null,
      actor: PushActor,
    ): Promise<PushDeviceDto> {
      if (!isPushConfigured()) {
        throw new ServiceUnavailableError(
          "PUSH_NOT_CONFIGURED",
          "Push notifications are not set up on this server",
        );
      }
      const row = await repository.upsertByEndpoint({
        userId: actor.id,
        endpoint: body.endpoint,
        p256dh: body.keys.p256dh,
        auth: body.keys.auth,
        userAgent: userAgent?.slice(0, USER_AGENT_MAX_LENGTH) || null,
      });
      return toPushDeviceDto(row);
    },

    /**
     * Removes one of the person's own devices (it stops receiving push). Someone else's device, or
     * one that does not exist: 404, the same answer for both.
     */
    async remove(id: string, actor: PushActor): Promise<void> {
      if (!(await repository.deleteOwn(actor.id, id))) {
        throw new NotFoundError("Device not found");
      }
    },
  };
}

export type PushSubscriptionService = ReturnType<
  typeof createPushSubscriptionService
>;

export const pushSubscriptionService = createPushSubscriptionService({
  repository: pushSubscriptionRepository,
  isPushConfigured: webPushGateway.isConfigured,
});
