const GOOGLE_SIGN_IN_ORIGIN = "https://accounts.google.com";

/** True only for an address on Google's sign-in origin (https, exactly that host). */
export function isGoogleSignInAddress(url: string): boolean {
  try {
    return new URL(url).origin === GOOGLE_SIGN_IN_ORIGIN;
  } catch {
    return false;
  }
}

/**
 * Sends the browser to Google's consent page. This is the one place the app leaves itself (Google
 * owns that page, so it cannot be a client-side route). The address is checked first: only
 * Google's sign-in origin is followed, whatever the server answered.
 */
export function goToGoogle(url: string): void {
  if (!isGoogleSignInAddress(url)) {
    throw new Error("Refused to leave for an address that is not Google's");
  }
  window.location.assign(url);
}
