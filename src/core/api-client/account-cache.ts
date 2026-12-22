import type { QueryClient } from "@tanstack/react-query";

// The person's own name is shown by more than one screen of more than one feature: the top bar
// reads the signed-in user (auth), "Profile & settings" reads their profile (profile), and the
// speaker's own page reads their speaker profile (speakers). A feature may not import another's
// internals, so the two keys they share are defined here, once, and each feature builds its own
// key object from them (authQueryKeys.me, profileQueryKeys.me).
//
// Why it matters: data stays fresh for a minute (see QueryProvider), so a name saved on one page
// would otherwise keep showing the old value on the others for that long.

export const accountQueryKeys = {
  /** The signed-in user (GET /api/auth/me): the name in the top bar. */
  me: ["auth", "me"] as const,
  /** The profile page's details (GET /api/me/profile). */
  profile: ["profile", "me"] as const,
};

/**
 * After the person's name changed, whichever page changed it: the top bar and the profile page
 * read it again. Whoever is not on screen simply has it marked as out of date.
 */
export function invalidateAccountNames(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: accountQueryKeys.me }),
    queryClient.invalidateQueries({ queryKey: accountQueryKeys.profile }),
  ]);
}
