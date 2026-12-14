"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState, useSyncExternalStore } from "react";
import { createQueryBlockageStore, NO_BLOCKAGE } from "./query-blockage-store";
import type { QueryBlockage } from "./query-blockage-store";

const getServerSnapshot = () => NO_BLOCKAGE;

/** Can the page on screen load its data? See createQueryBlockageStore for what counts. */
export function useQueryBlockage(): QueryBlockage {
  const queryClient = useQueryClient();
  const [store] = useState(() => createQueryBlockageStore(queryClient));
  return useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    getServerSnapshot,
  );
}
