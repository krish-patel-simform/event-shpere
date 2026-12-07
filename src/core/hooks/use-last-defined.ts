"use client";

import { useState } from "react";

/**
 * The latest value that was not `undefined`. For the numbers and options AROUND a list (the count
 * on each tab, the choices of a select) that come with the list's own answer: while the next
 * page of the list loads, they stay as they were instead of vanishing, so the tabs and the
 * select do not flicker. Never use it for the rows of a list: those must not outlive their query.
 */
export function useLastDefined<T>(value: T | undefined): T | undefined {
  const [last, setLast] = useState(value);
  // Storing what the last render saw is done while rendering (React re-renders at once), not in
  // an effect, so there is never a frame with the old value.
  if (value !== undefined && value !== last) setLast(value);
  return value ?? last;
}
