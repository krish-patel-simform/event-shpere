import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, parseBody, PER_USER_HEADERS, route } from "@/src/core/http";
import {
  pushDeviceSchema,
  pushStatusSchema,
  pushSubscribeBody,
} from "@/src/features/notifications";
import { pushSubscriptionService } from "@/src/features/notifications/server";

// GET: whether push works on this server, and the signed-in person's devices:
// `{ configured, devices: [{ id, label, createdAt, lastUsedAt }] }`. A device never shows its
// address or its keys. There is no user id anywhere in the request: whose devices these are comes
// from the login. Personal, so no shared cache may keep it.
export const GET = route(
  { permission: [PERMISSION.NOTIFICATION_VIEW], rateLimit: "user-read" },
  async ({ currentUser }) => {
    const status = await pushSubscriptionService.status(currentUser);
    return ok(pushStatusSchema.parse(status), { headers: PER_USER_HEADERS });
  },
);

// POST `{ endpoint, keys: { p256dh, auth } }` (what the browser's `subscription.toJSON()` gives):
// saves the browser as a push device. 200 with the device, whether it is new or already known
// (subscribing again from the same browser is not an error and makes no second device). 400 for an
// address that is not https or keys of the wrong shape. 503 PUSH_NOT_CONFIGURED when the server has
// no VAPID keys. The browser's name comes from the request's own User-Agent header, not the body.
export const POST = route(
  { permission: [PERMISSION.NOTIFICATION_VIEW], rateLimit: "user-write" },
  async ({ req, currentUser }) => {
    const body = await parseBody(req, pushSubscribeBody);
    const device = await pushSubscriptionService.subscribe(
      body,
      req.headers.get("user-agent"),
      currentUser,
    );
    return ok(pushDeviceSchema.parse(device), { headers: PER_USER_HEADERS });
  },
);
