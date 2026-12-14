import { publicEventHref } from "../routes";

// The browser side of sharing an event: which link is shared, the text that goes with it, and
// the two browser APIs (the operating system's share sheet, the clipboard). Pure or tiny, so they
// are tested without a browser; the dialog only wires them to buttons.

/**
 * The link people share: the event's public page, with no query string or fragment (nothing
 * from the address bar such as `?payment=...` or `#schedule` is ever passed on). `origin` is
 * where the app is open (window.location.origin), so it is right locally and in production.
 */
export function eventShareUrl(origin: string, slug: string): string {
  return new URL(publicEventHref(slug), origin).toString();
}

/** True when this browser can open the operating system's share sheet (most phones, some desktops). */
export function canShareNatively(
  nav: Pick<Navigator, "share"> | undefined,
): boolean {
  return typeof nav?.share === "function";
}

/** The user closing the share sheet is not an error: the browser reports it as an AbortError. */
export function isShareCancelled(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

/**
 * Puts the text on the clipboard. false when the browser does not allow it (an insecure
 * http: page, a denied permission), so the caller can ask the person to copy it by hand.
 */
export async function copyToClipboard(
  text: string,
  nav: Pick<Navigator, "clipboard"> | undefined,
): Promise<boolean> {
  if (!nav?.clipboard?.writeText) return false;
  try {
    await nav.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
