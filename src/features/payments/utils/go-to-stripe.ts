/** Only an https URL is ever followed. Null for anything else (http, javascript:, data:, junk). */
function toHttpsUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Sends the browser to a Stripe page (onboarding). Stripe is another site, so this is the one place
 * that leaves the app with `window.location`; everything else uses the router. The URL comes from
 * our own API but is still checked: only https is followed. Returns false when the URL is refused,
 * so the caller can show an error instead of going nowhere.
 */
export function goToStripe(
  url: string,
  navigate: (url: string) => void = (target) => window.location.assign(target),
): boolean {
  const safe = toHttpsUrl(url);
  if (safe === null) return false;
  navigate(safe);
  return true;
}

/** A tab opened for Stripe before its URL is known. */
export type StripeTab = {
  /** Points the tab at the URL. False (and the tab is closed) when the URL is refused. */
  show: (url: string) => boolean;
  /** Closes the tab, for when the request that should have given the URL failed. */
  close: () => void;
};

type TabWindow = {
  opener: unknown;
  closed: boolean;
  close: () => void;
  location: { href: string };
};

/**
 * Opens a blank tab for the Stripe dashboard. It has to run straight from the click: the URL only
 * arrives after the API answers, and a tab opened after that wait is blocked like a pop-up. The
 * tab's `opener` is cut, so the page that loads there cannot reach back to this one. Returns null
 * when the browser refuses the tab; the caller then falls back to `goToStripe` in this tab.
 */
export function openStripeTab(
  open: () => TabWindow | null = () => window.open("about:blank", "_blank"),
): StripeTab | null {
  const tab = open();
  if (!tab) return null;
  tab.opener = null;

  return {
    show(url) {
      const safe = toHttpsUrl(url);
      if (safe === null) {
        tab.close();
        return false;
      }
      tab.location.href = safe;
      return true;
    },
    close() {
      if (!tab.closed) tab.close();
    },
  };
}
