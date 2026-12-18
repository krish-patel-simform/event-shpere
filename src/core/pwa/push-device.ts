import { baseApiService } from "../api-client/base-api.service";

// THIS browser's push subscription: asking permission, subscribing with the browser's PushManager,
// remembering which server row it became, and removing it again. Browser code only (it needs
// `navigator`, `Notification` and the service worker); the notifications feature builds the card
// on it, and the logout uses `detachThisPushDevice`. It lives in core so the auth feature can call
// it without importing the notifications feature (they would import each other).
//
// The page never sees whether a message arrives: the server sends it, the service worker
// (app/sw.ts) shows it. This file only registers and unregisters the browser.

/** The push devices API (the base `/api` is added by the shared axios instance). */
export const PUSH_SUBSCRIPTIONS_URL = "/me/push-subscriptions";

/**
 * Which server row (its id) is this browser's subscription. The server never gives back the
 * address, so this is how the device list can say "this device". Only an id: it is not a secret.
 */
const DEVICE_ID_KEY = "eventsphere.push-device-id";

/** How long a logout waits for the server to forget this device: it must never hold the logout. */
const DETACH_TIMEOUT_MS = 3_000;

// ---- What this browser can do ---------------------------------------------------------------

/** Whether this browser has the three parts web push needs (iOS only has them in an installed app). */
export function isPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

/**
 * The page's service worker, or undefined when there is none: `pnpm dev` has no worker, and the
 * first visit may not have installed it yet. Checked first because `serviceWorker.ready` never
 * answers when no worker is registered, and the card would wait for ever.
 */
async function getWorkerRegistration(): Promise<
  ServiceWorkerRegistration | undefined
> {
  if (!isPushSupported()) return undefined;
  if (!(await navigator.serviceWorker.getRegistration())) return undefined;
  // Registered but maybe still installing: `ready` answers once it is active, which push needs.
  return navigator.serviceWorker.ready;
}

/** `Uint8Array` of a base64url text: the form `pushManager.subscribe` wants the public key in. */
export function urlBase64ToUint8Array(
  base64Url: string,
): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let index = 0; index < raw.length; index += 1) {
    bytes[index] = raw.charCodeAt(index);
  }
  return bytes;
}

// ---- The remembered server row --------------------------------------------------------------

/** The id of this browser's row on the server, or null. Storage can be blocked: then null. */
export function readStoredDeviceId(): string | null {
  try {
    return window.localStorage.getItem(DEVICE_ID_KEY);
  } catch {
    return null;
  }
}

export function storeDeviceId(id: string): void {
  try {
    window.localStorage.setItem(DEVICE_ID_KEY, id);
  } catch {
    // Storage blocked: the device still works, it just cannot be marked "this device" in the list.
  }
}

export function clearStoredDeviceId(): void {
  try {
    window.localStorage.removeItem(DEVICE_ID_KEY);
  } catch {
    // Nothing to clear if storage is blocked.
  }
}

// ---- Subscribing ----------------------------------------------------------------------------

/** What the server stores for a device: the address and the two keys. Secrets: never shown or logged. */
export type BrowserSubscription = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

export type SubscribeOutcome =
  | { status: "subscribed"; subscription: BrowserSubscription }
  /** This browser has no web push (an old browser, or iOS outside an installed app). */
  | { status: "unsupported" }
  /** The app's service worker is not running (always the case under `pnpm dev`). */
  | { status: "no-worker" }
  /** The person (or their browser settings) blocked notifications for this site. */
  | { status: "denied" }
  /** The person closed the permission prompt without choosing. */
  | { status: "dismissed" };

/** Reads the address and keys out of a browser subscription, or throws when it has none. */
function toBrowserSubscription(
  subscription: PushSubscription,
): BrowserSubscription {
  const { endpoint, keys } = subscription.toJSON();
  if (!endpoint || !keys?.p256dh || !keys.auth) {
    throw new Error("The browser gave a push subscription without its keys");
  }
  return { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}

/**
 * Asks permission and subscribes this browser to push with the server's public key. MUST be called
 * from a click: a browser refuses (or the person never sees) a permission prompt that appears on
 * its own. Nothing is sent to our server here; the caller does that with what this returns.
 *
 * The permission is asked only after the checks that can fail without the person's help (no push
 * support, no worker), so nobody is asked for a permission that could not be used.
 */
export async function subscribeThisBrowser(
  publicKey: string,
): Promise<SubscribeOutcome> {
  if (!isPushSupported()) return { status: "unsupported" };
  const registration = await getWorkerRegistration();
  if (!registration) return { status: "no-worker" };

  const permission = await Notification.requestPermission();
  if (permission === "denied") return { status: "denied" };
  if (permission !== "granted") return { status: "dismissed" };

  const options = {
    userVisibleOnly: true, // every push shows a notification: the only kind browsers allow
    applicationServerKey: urlBase64ToUint8Array(publicKey),
  };
  let subscription: PushSubscription;
  try {
    subscription = await registration.pushManager.subscribe(options);
  } catch (error) {
    // This browser is already subscribed with ANOTHER public key (the VAPID keys were changed):
    // that one cannot be reused. Drop it and subscribe again with the current key.
    if (!(
      error instanceof DOMException && error.name === "InvalidStateError"
    )) {
      throw error;
    }
    await (await registration.pushManager.getSubscription())?.unsubscribe();
    subscription = await registration.pushManager.subscribe(options);
  }
  return {
    status: "subscribed",
    subscription: toBrowserSubscription(subscription),
  };
}

// ---- Reading and removing -------------------------------------------------------------------

/** What the card needs to know about THIS browser, read in one go. */
export type ThisBrowserPush = {
  supported: boolean;
  /** The service worker is running (false under `pnpm dev`). */
  workerActive: boolean;
  /** The site's notification permission; "default" = never asked. */
  permission: NotificationPermission;
  /** The browser holds a push subscription for this site. */
  subscribed: boolean;
  /** The id of this browser's row on the server, when this browser remembers one. */
  deviceId: string | null;
};

export async function readThisBrowserPush(): Promise<ThisBrowserPush> {
  if (!isPushSupported()) {
    return {
      supported: false,
      workerActive: false,
      permission: "default",
      subscribed: false,
      deviceId: null,
    };
  }
  const registration = await getWorkerRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  return {
    supported: true,
    workerActive: registration !== undefined,
    permission: Notification.permission,
    subscribed: Boolean(subscription),
    deviceId: readStoredDeviceId(),
  };
}

/** Unsubscribes this browser from push (no message can reach it any more). Never throws. */
export async function removeBrowserSubscription(): Promise<void> {
  try {
    const registration = await getWorkerRegistration();
    await (await registration?.pushManager.getSubscription())?.unsubscribe();
  } catch {
    // Already gone, or the browser refused: either way nothing is left to remove from here.
  }
}

/**
 * Called by the logout BEFORE the session ends (afterwards the server would answer 401): stops
 * pushes reaching this browser and asks the server to forget it, so the next person to use the
 * browser does not get the previous person's notifications. Best effort and quick: it never throws
 * and never waits long, because a logout must always work. If the server could not be reached, the
 * browser is already unsubscribed, so the server's row dies by itself (the push service answers
 * "gone" and the worker switches it off).
 */
export async function detachThisPushDevice(): Promise<void> {
  try {
    const id = readStoredDeviceId();
    await removeBrowserSubscription();
    clearStoredDeviceId();
    if (id) {
      await baseApiService.delete(
        `${PUSH_SUBSCRIPTIONS_URL}/${encodeURIComponent(id)}`,
        { timeout: DETACH_TIMEOUT_MS },
      );
    }
  } catch {
    // Best effort, see above.
  }
}
