"use client";

import { LogOut, Menu, Search, X } from "lucide-react";
import Link from "next/link";
import { useRef, type ReactNode } from "react";
import {
  Alert,
  Avatar,
  buttonStyles,
  cn,
  Logo,
  ThemeToggle,
} from "@/src/core/ui";
import { OfflineBanner } from "@/src/core/network/OfflineBanner";
import { InstallButton } from "@/src/core/pwa/InstallButton";
import { AUTH_ROUTES } from "@/src/features/auth";
import { NotificationBell } from "@/src/features/notifications";
import { SidebarNav } from "./SidebarNav";

export type DashboardUser = {
  name: string;
  /** Second line under the name, e.g. "Attendee · organizer pending". */
  roleLabel: string;
  /** The profile photo's URL; null or missing = the initials. */
  avatarUrl?: string | null;
};

type LogoutProps = {
  /** Ends the session. What happens next (redirect, cache) is up to the parent. */
  onLogout: () => void;
  /** The logout request is running: the button is disabled so it is not sent twice. */
  isLoggingOut: boolean;
  /** The last logout attempt failed: the user is still signed in, so say so. */
  logoutFailed: boolean;
};

function SidebarContent({
  user,
  isOffline,
  onNavigate,
  onLogout,
  isLoggingOut,
  showPreferences = false,
}: {
  user: DashboardUser | null;
  isOffline: boolean;
  onNavigate?: () => void;
  /**
   * Theme switch and "Install app" inside the menu. Only the phone drawer sets it: from `lg` up
   * the top bar has room for them, below `lg` it does not.
   */
  showPreferences?: boolean;
} & Pick<LogoutProps, "onLogout" | "isLoggingOut">) {
  return (
    <div className="flex h-full flex-col gap-6 p-4">
      <Link href="/dashboard" onClick={onNavigate} className="px-1">
        <Logo />
      </Link>
      <div className="flex-1 overflow-y-auto">
        <SidebarNav onNavigate={onNavigate} />
      </div>
      {showPreferences && (
        <div className="space-y-3 border-t border-line pt-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium">Theme</span>
            <ThemeToggle />
          </div>
          {/* Renders nothing when the app is installed or cannot be installed. */}
          <InstallButton showLabel className="w-full" />
        </div>
      )}
      {user ? (
        <div className="flex items-center gap-3 border-t border-line pt-4">
          <Avatar name={user.name} src={user.avatarUrl} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{user.name}</p>
            <p className="text-xs text-muted">{user.roleLabel}</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            // Logging out ends the session on the SERVER; offline it would fail and leave the
            // person signed in on a device they believe they left. Better to say so.
            disabled={isLoggingOut || isOffline}
            aria-busy={isLoggingOut || undefined}
            aria-label="Log out"
            title={isOffline ? "Logging out needs a connection" : "Log out"}
            className="rounded-md p-2 text-muted hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-60"
          >
            <LogOut aria-hidden="true" className="size-4" />
          </button>
        </div>
      ) : isOffline ? null : (
        // Offline and nobody known: Log in / Sign up would only fail. The notice says why.
        <div className="flex gap-2 border-t border-line pt-4">
          <Link
            href={AUTH_ROUTES.login}
            onClick={onNavigate}
            className={buttonStyles({ fullWidth: true })}
          >
            Log in
          </Link>
          <Link
            href={AUTH_ROUTES.signup}
            onClick={onNavigate}
            className={buttonStyles({ variant: "secondary", fullWidth: true })}
          >
            Sign up
          </Link>
        </div>
      )}
    </div>
  );
}

/**
 * Layout of the app: side menu (a slide-in drawer below `lg`), top bar with search,
 * notifications and the user, and the page content. `user: null` is a guest: log in and
 * sign up links instead of the user, notifications and log out.
 */
export function DashboardShell({
  user,
  isOffline = false,
  onLogout,
  isLoggingOut,
  logoutFailed,
  children,
}: {
  user: DashboardUser | null;
  /**
   * The user could not be loaded because there is no network. The page is shown (it may come from
   * the service worker's saved copies) with a notice, and without Log in / Sign up, which would only fail.
   */
  isOffline?: boolean;
  children: ReactNode;
} & LogoutProps) {
  // The drawer is a native <dialog>: the browser gives it a focus trap and the Escape key.
  const drawer = useRef<HTMLDialogElement>(null);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]">
      <aside className="hidden border-r border-line bg-surface lg:block">
        <div className="sticky top-0 h-dvh">
          <SidebarContent
            user={user}
            isOffline={isOffline}
            onLogout={onLogout}
            isLoggingOut={isLoggingOut}
          />
        </div>
      </aside>

      <dialog
        ref={drawer}
        aria-label="Menu"
        onClick={(event) => {
          // A click on the dark backdrop is a click on the <dialog> element itself.
          if (event.target === drawer.current) drawer.current?.close();
        }}
        className="m-0 h-dvh max-h-none w-72 max-w-[85vw] bg-surface text-foreground backdrop:bg-black/50 lg:hidden"
      >
        <button
          type="button"
          onClick={() => drawer.current?.close()}
          aria-label="Close menu"
          className="absolute right-2 top-2 rounded-md p-2 text-muted"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
        <SidebarContent
          user={user}
          isOffline={isOffline}
          onNavigate={() => drawer.current?.close()}
          onLogout={onLogout}
          isLoggingOut={isLoggingOut}
          showPreferences
        />
      </dialog>

      <div className="flex min-h-dvh min-w-0 flex-col">
        {/* Sticky: the top bar stays in view while the page scrolls under it. */}
        {/* h-16 = 4rem. A side panel that sticks while scrolling must stop BELOW this bar:
            `lg:sticky lg:top-20` (4rem for the bar + 1rem of space). A smaller top (top-4) slides the
            panel under the bar. A test checks every sticky panel. The side padding is the same as
            <main>'s (px-4, sm:px-8), so the search box and the avatar line up with the content. */}
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 border-b border-line bg-surface px-4 sm:px-8">
          <button
            type="button"
            onClick={() => drawer.current?.showModal()}
            aria-label="Open menu"
            className="rounded-md p-2 lg:hidden"
          >
            <Menu aria-hidden="true" className="size-5" />
          </button>

          {/* TODO(DISC-2): wire to the events/speakers/sessions search. */}
          <form
            role="search"
            onSubmit={(event) => event.preventDefault()}
            className="relative max-w-xl flex-1"
          >
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
            />
            <input
              type="search"
              aria-label="Search events, speakers, sessions"
              placeholder="Search events, speakers, sessions"
              className="w-full rounded-md border border-field bg-surface py-2 pl-9 pr-3 text-sm placeholder:text-muted/70"
            />
          </form>

          <div className="ml-auto flex items-center gap-3">
            {/* Below `lg` these two live in the menu drawer, so the bar keeps room for the search. */}
            <div className="hidden items-center gap-3 lg:flex">
              <InstallButton />
              <ThemeToggle />
            </div>
            {user ? (
              <>
                {/* Below `lg` the menu drawer has the "Notifications" link instead, so the bell is
                    hidden there. It stays MOUNTED (display: none does not unmount it), so the live
                    stream still runs and a new notification's popup, which is drawn into <body>,
                    still shows on a phone. */}
                <div className="hidden lg:block">
                  <NotificationBell />
                </div>
                <Avatar name={user.name} src={user.avatarUrl} />
              </>
            ) : isOffline ? null : (
              <Link
                href={AUTH_ROUTES.login}
                className={cn(buttonStyles(), "hidden sm:inline-flex")}
              >
                Log in
              </Link>
            )}
          </div>
        </header>

        <main className="flex-1 bg-canvas px-4 py-6 sm:px-8 sm:py-8">
          {/* The shell's own `isOffline` prop is used for the menus; the banner reads the shared
              fact (DashboardSession provides it), which is the same one. */}
          <OfflineBanner className="mx-auto mb-5 max-w-4xl" />
          {logoutFailed && (
            <Alert
              tone="error"
              title="We couldn't log you out"
              className="mx-auto mb-5 max-w-4xl"
            >
              You are still signed in. Check your connection and try again.
            </Alert>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
