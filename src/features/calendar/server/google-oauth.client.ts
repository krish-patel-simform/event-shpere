import "server-only";
import * as oidc from "openid-client";
import { env } from "../../../config/env";
import { ServiceUnavailableError } from "../../../core/http/errors";

// The ONLY file that talks to Google's sign-in (OAuth 2.0 + OpenID Connect) through
// openid-client. The service never sees the library, so it is easy to mock in tests.

const GOOGLE_ISSUER = new URL("https://accounts.google.com");

/**
 * What we ask the person to allow. openid + email give the ID token its email (shown as
 * "Connected as ..."); calendar.events is the narrowest scope that can create, update and delete
 * events. They must also be listed under Data Access in Google Auth Platform.
 */
export const GOOGLE_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/calendar.events",
] as const;

type GoogleSettings = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
};

function readSettings(): GoogleSettings {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI } = env;
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REDIRECT_URI) {
    throw new ServiceUnavailableError(
      "GOOGLE_NOT_CONFIGURED",
      "Google Calendar is not set up on this server",
    );
  }
  return {
    clientId: GOOGLE_CLIENT_ID,
    clientSecret: GOOGLE_CLIENT_SECRET,
    redirectUri: GOOGLE_REDIRECT_URI,
  };
}

// Discovery downloads Google's endpoint addresses once. The promise is kept so every request
// shares one download; a failed download is forgotten so the next request tries again.
let configPromise: Promise<oidc.Configuration> | undefined;

function getConfig(): Promise<oidc.Configuration> {
  const { clientId, clientSecret } = readSettings();
  configPromise ??= oidc
    .discovery(GOOGLE_ISSUER, clientId, clientSecret)
    .catch((error: unknown) => {
      configPromise = undefined;
      throw error;
    });
  return configPromise;
}

/** The secrets of one Connect attempt. They are kept on our side (Redis), never sent to the browser. */
export type AuthorizationChecks = {
  state: string;
  nonce: string;
  codeVerifier: string;
};

/** New random values for one Connect attempt. */
export function createAuthorizationChecks(): AuthorizationChecks {
  return {
    state: oidc.randomState(),
    nonce: oidc.randomNonce(),
    codeVerifier: oidc.randomPKCECodeVerifier(),
  };
}

/** The Google page the person is sent to. */
export async function buildGoogleAuthorizationUrl(
  checks: AuthorizationChecks,
): Promise<string> {
  const config = await getConfig();
  const url = oidc.buildAuthorizationUrl(config, {
    redirect_uri: readSettings().redirectUri,
    scope: GOOGLE_SCOPES.join(" "),
    state: checks.state,
    nonce: checks.nonce,
    code_challenge: await oidc.calculatePKCECodeChallenge(checks.codeVerifier),
    code_challenge_method: "S256",
    // offline: ask for a refresh token. consent: show the screen every time, because Google
    // only sends a refresh token when the person consents.
    access_type: "offline",
    prompt: "consent",
  });
  return url.href;
}

export type GoogleGrant = {
  /** Missing when Google did not send one: the caller must refuse, a connection is useless without it. */
  refreshToken: string | undefined;
  /** From the verified ID token. */
  email: string | undefined;
  /** What the person actually allowed. They can untick the calendar box. */
  scope: string;
};

/**
 * Swaps the `code` Google put in the callback query for tokens. The library checks the `state`,
 * the PKCE verifier and the ID token's signature and nonce, and throws when any is wrong.
 *
 * The library sends the callback URL (without its query) to Google as `redirect_uri`, and Google
 * requires it to equal the one used in the authorization request. So the URL is built from the
 * configured redirect URI plus Google's query, never from the incoming request (behind a proxy
 * its host or protocol can differ).
 */
export async function exchangeAuthorizationCode(
  callbackQuery: URLSearchParams,
  checks: AuthorizationChecks,
): Promise<GoogleGrant> {
  const config = await getConfig();
  const callbackUrl = new URL(readSettings().redirectUri);
  callbackUrl.search = callbackQuery.toString();
  const tokens = await oidc.authorizationCodeGrant(config, callbackUrl, {
    expectedState: checks.state,
    expectedNonce: checks.nonce,
    pkceCodeVerifier: checks.codeVerifier,
  });
  const claims = tokens.claims();
  return {
    refreshToken: tokens.refresh_token,
    email: typeof claims?.email === "string" ? claims.email : undefined,
    scope: tokens.scope ?? "",
  };
}

/**
 * Swaps the stored refresh token for a fresh access token (valid about an hour). The access token
 * is used for one sync and thrown away; it is never saved. Throws a ResponseBodyError with
 * `invalid_grant` when the refresh token is dead (see isInvalidGrant).
 */
export async function refreshGoogleAccessToken(
  refreshToken: string,
): Promise<string> {
  const config = await getConfig();
  const tokens = await oidc.refreshTokenGrant(config, refreshToken);
  return tokens.access_token;
}

/** Tells Google the token is no longer wanted (Disconnect). */
export async function revokeGoogleToken(refreshToken: string): Promise<void> {
  const config = await getConfig();
  await oidc.tokenRevocation(config, refreshToken);
}

/**
 * True when Google says the refresh token is dead: the person removed access, or the token
 * expired (7 days while the app is in Testing). The person must connect again.
 */
export function isInvalidGrant(error: unknown): boolean {
  return (
    error instanceof oidc.ResponseBodyError && error.error === "invalid_grant"
  );
}
