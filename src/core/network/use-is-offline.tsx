"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useOnlineStatus } from "./use-online-status";

/** What the page already knows beyond the browser's own flag: "the server cannot be reached". */
const ServerUnreachableContext = createContext(false);

/**
 * Tells everything below that the server cannot be reached, although the browser may still say it
 * is online (a dead or weak connection). The signed-in shell sets it when `/api/auth/me` fails with
 * no answer, so the buttons below agree with the "You're offline" notice above them.
 */
export function ServerUnreachableProvider({
  unreachable,
  children,
}: {
  unreachable: boolean;
  children: ReactNode;
}) {
  return (
    <ServerUnreachableContext.Provider value={unreachable}>
      {children}
    </ServerUnreachableContext.Provider>
  );
}

/**
 * True when a request that changes something (register, book, vote, pay) cannot work right now:
 * the browser says it is offline, or the shell found the server unreachable. A button that needs
 * the server is then disabled, with {@link NeedsConnectionNote} under it as the reason.
 */
export function useIsOffline(): boolean {
  const unreachable = useContext(ServerUnreachableContext);
  const online = useOnlineStatus();
  return unreachable || !online;
}
