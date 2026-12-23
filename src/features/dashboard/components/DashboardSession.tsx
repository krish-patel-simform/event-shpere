"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useLayoutEffect, type ReactNode } from "react";
import { isNetworkError } from "@/src/core/api-client/network-error";
import { OfflineGuard } from "@/src/core/network/OfflineGuard";
import { ServerUnreachableProvider } from "@/src/core/network/use-is-offline";
import { useOnlineStatus } from "@/src/core/network/use-online-status";
import { usePersistPersonalData } from "@/src/core/pwa/usePersistPersonalData";
import { Alert, Button } from "@/src/core/ui";
import { agendaPersistRule } from "@/src/features/agenda";
import {
  askMeOnceWithoutRetry,
  AUTH_ROUTES,
  mePersistRule,
  PermissionProvider,
  useLogout,
  useMe,
  useRetryMeWhileUnreachable,
} from "@/src/features/auth";
import { ticketsPersistRule } from "@/src/features/registrations";
import { speakerSchedulePersistRule } from "@/src/features/sessions";
import { roleLabel } from "@/src/core/auth/role-label";
import { DashboardShell } from "./DashboardShell";

/** What of the signed-in user's own data may be kept on the device. Each feature names its part. */
const PERSONAL_DATA_RULES = [
  mePersistRule,
  agendaPersistRule,
  ticketsPersistRule,
  speakerSchedulePersistRule,
] as const;

function SessionLoading({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-label={label}
      className="grid min-h-dvh place-items-center bg-canvas"
    >
      <div className="w-64 animate-pulse space-y-3 motion-reduce:animate-none">
        <div className="h-8 w-40 rounded bg-surface-subtle" />
        <div className="h-4 rounded bg-surface-subtle" />
        <div className="h-4 w-3/4 rounded bg-surface-subtle" />
      </div>
    </div>
  );
}

/**
 * Loads the user (GET /api/auth/me) and shows the shell with them. Nobody signed in (401) is a
 * guest: the shell shows log in / sign up, public pages work, and private pages are closed by
 * their PermissionGate. Any other failure offers a retry.
 */
export function DashboardSession({ children }: { children: ReactNode }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const logout = useLogout();
  // Once logged out the user is gone from the cache; without `enabled: false` this component,
  // still on screen until the redirect lands, would fetch /me again.
  const {
    data: me,
    error,
    isPending,
    refetch,
    isRefetching,
  } = useMe({ enabled: !logout.isSuccess });
  const isGuest = error?.status === 401;
  // No connection: the request got no answer at all. That says nothing about the account, and the
  // page may be one the service worker saved, so it is shown (see the shell below).
  const isNetworkDown = isNetworkError(error);
  // Also offline when the browser says so, even if the user was loaded earlier and nothing has
  // failed yet: the notice must not wait for the next failed request.
  const isOnline = useOnlineStatus();
  const isOffline = isNetworkDown || !isOnline;
  // While nothing answers, ask again every few seconds (without disturbing the page), so the notice
  // goes away by itself when the server is back. Not after a logout: the user is gone on purpose.
  useRetryMeWhileUnreachable(isNetworkDown && !logout.isSuccess);

  // The user's own data (who they are, their agenda, their tickets) is kept on the device while
  // they are signed in, brought back when the app opens with no connection, and deleted when the
  // session ends. Before any early return below: hooks keep their order.
  usePersistPersonalData({
    userId: me && !isGuest ? me.id : null,
    signedOut: isGuest,
    // No answer from the server and nobody known: ask the device who it remembers. If it knows,
    // ask the server about them again, so the page ends up in the usual "known user, no
    // connection" state (the notice, the polling) rather than the user silently looking online.
    openedOffline: isNetworkDown && !me,
    onRestoredOffline: () => void askMeOnceWithoutRetry(queryClient),
    rules: PERSONAL_DATA_RULES,
  });

  // Leaving this layout hides it (React <Activity>) instead of unmounting it, so a finished logout
  // would stay "done" here, and the layout would show "Signing out" for ever the next time it is
  // opened (e.g. after logging in as someone else). Forget the logout as the layout is hidden.
  const { reset: resetLogout } = logout;
  useLayoutEffect(() => () => resetLogout(), [resetLogout]);

  const handleLogout = () =>
    logout.mutate(undefined, {
      onSuccess: () => router.replace(AUTH_ROUTES.login),
    });

  // From the click until the redirect lands (the request is running, then logged out): show
  // nothing of the signed-in area, so the user cannot do anything else meanwhile. If the logout
  // fails, the page comes back with the message below the menu.
  if (logout.isPending || logout.isSuccess) {
    return <SessionLoading label="Signing out" />;
  }

  // A 401 is not a failure: it is a guest, shown below. Neither is having no connection: the page
  // is shown below with an offline notice. Any other failure (a server error) offers a retry.
  if (error && !isGuest && !isNetworkDown) {
    return (
      <div className="grid min-h-dvh place-items-center bg-canvas p-4">
        <Alert
          tone="error"
          title="We couldn't load your account"
          className="max-w-md"
        >
          Check your connection and try again.
          <Button
            variant="secondary"
            onClick={() => refetch()}
            isPending={isRefetching}
            className="mt-3"
          >
            Try again
          </Button>
        </Alert>
      </div>
    );
  }

  if (isPending) return <SessionLoading label="Loading" />;

  // Only here, once /me has answered (user or guest): the provider reuses this cache entry (no
  // second request), and it unmounts on the screens above, so it never fetches /me after logout.
  // A 401 after a refetch keeps the old `me` in the cache: a guest must not show it. A refetch that
  // fails for lack of network keeps it too, and that one is right to show: nothing says the user
  // changed. With no user at all (offline from the start) the user stays unknown: no name, no
  // permissions, no Log in.
  return (
    <PermissionProvider>
      {/* Around the whole shell: the offline banner in it, and the buttons in the page, read the
          same fact ("the server cannot be reached"), so they always agree. */}
      <ServerUnreachableProvider unreachable={isNetworkDown}>
        <DashboardShell
          isOffline={isOffline}
          user={
            me && !isGuest
              ? {
                  name: `${me.firstName} ${me.lastName}`,
                  roleLabel: roleLabel(me.role),
                  avatarUrl: me.avatarUrl,
                }
              : null
          }
          onLogout={handleLogout}
          isLoggingOut={logout.isPending}
          logoutFailed={logout.isError}
        >
          {/* Instead of a skeleton that never ends, a page that cannot load its data shows the
              offline message (no reload). A page that already loaded is left alone. */}
          <OfflineGuard>{children}</OfflineGuard>
        </DashboardShell>
      </ServerUnreachableProvider>
    </PermissionProvider>
  );
}
