import { z } from "zod";

// The push devices API's contract. A "device" is one browser that allowed push: the browser gives
// the page a subscription (an address plus two keys), the page sends it here, and the server keeps
// it so a notification can reach that browser with every tab closed.
//
// The address and the two keys are SECRETS (anyone who holds them can push to that browser): they
// are accepted on the way in and never appear in anything the API answers.

/** The longest device address accepted. Real ones are a few hundred characters. */
const ENDPOINT_MAX_LENGTH = 2048;

//* POST /api/me/push-subscriptions
// The body is what the browser's `subscription.toJSON()` gives. Anything else in it (such as
// `expirationTime`) is ignored. The keys are checked for their exact shape, so a corrupt or invented
// subscription is a 400 here and can never reach the code that sends:
//   p256dh = the device's public key, 65 bytes  = 87 characters of unpadded base64url
//   auth   = the shared secret,        16 bytes = 22 characters of unpadded base64url
export const pushSubscribeBody = z.object({
  endpoint: z
    .url("Endpoint must be a valid URL")
    .max(ENDPOINT_MAX_LENGTH, "Endpoint is too long")
    // Push services are https only, and the server will call this address: nothing else is accepted.
    .refine((value) => value.startsWith("https://"), "Endpoint must use https"),
  keys: z.object({
    p256dh: z
      .string()
      .regex(/^[A-Za-z0-9_-]{87}$/, "p256dh must be a 65-byte base64url key"),
    auth: z
      .string()
      .regex(/^[A-Za-z0-9_-]{22}$/, "auth must be a 16-byte base64url secret"),
  }),
});
export type PushSubscribeBody = z.infer<typeof pushSubscribeBody>;

//* [id] routes: a uuid, so a malformed id is a 400 and never reaches Postgres.
export const pushDeviceIdParam = z.object({
  id: z.uuid("Device id must be a valid id"),
});

/** One device as the settings card shows it. Never the address or the keys. */
export const pushDeviceSchema = z.object({
  id: z.uuid(),
  /** A readable name worked out from the browser's user agent, such as "Chrome on Windows". */
  label: z.string().min(1),
  /** ISO 8601, UTC. */
  createdAt: z.iso.datetime(),
  /** The last time a push to this device was accepted; null = never yet. */
  lastUsedAt: z.iso.datetime().nullable(),
});
export type PushDeviceDto = z.infer<typeof pushDeviceSchema>;

//* GET /api/me/push-subscriptions
// `configured` = this server has its VAPID keys, so push can work at all. The public key itself is
// not sent: the browser reads it from NEXT_PUBLIC_VAPID_PUBLIC_KEY.
export const pushStatusSchema = z.object({
  configured: z.boolean(),
  devices: z.array(pushDeviceSchema),
});
export type PushStatusDto = z.infer<typeof pushStatusSchema>;
