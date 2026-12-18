/** @jest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import type { NotificationDto } from "../../schemas/notification.schema";
import {
  MAX_VISIBLE_TOASTS,
  useNotificationToasts,
} from "../useNotificationToasts";

const make = (n: number): NotificationDto => ({
  id: `7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d${String(n).padStart(2, "0")}`,
  type: "registration_confirmed",
  title: `Notification ${n}`,
  body: "",
  createdAt: "2026-12-17T09:00:00.000Z",
  readAt: null,
  isUrgent: false,
});

describe("useNotificationToasts", () => {
  it("starts with no popup", () => {
    const { result } = renderHook(() => useNotificationToasts());

    expect(result.current.toasts).toEqual([]);
  });

  it("shows a new notification first", () => {
    const { result } = renderHook(() => useNotificationToasts());

    act(() => result.current.push(make(1)));
    act(() => result.current.push(make(2)));

    expect(result.current.toasts.map((toast) => toast.title)).toEqual([
      "Notification 2",
      "Notification 1",
    ]);
  });

  it("never shows the same notification twice (a reconnect can deliver it again)", () => {
    const { result } = renderHook(() => useNotificationToasts());

    act(() => result.current.push(make(1)));
    act(() => result.current.push(make(1)));

    expect(result.current.toasts).toHaveLength(1);
  });

  it("keeps only the newest few when a burst arrives", () => {
    const { result } = renderHook(() => useNotificationToasts());

    act(() => {
      for (let i = 1; i <= MAX_VISIBLE_TOASTS + 2; i += 1) {
        result.current.push(make(i));
      }
    });

    expect(result.current.toasts).toHaveLength(MAX_VISIBLE_TOASTS);
    expect(result.current.toasts[0].title).toBe(
      `Notification ${MAX_VISIBLE_TOASTS + 2}`,
    );
    expect(result.current.toasts.at(-1)?.title).toBe("Notification 3");
  });

  it("dismisses one popup by its id and leaves the others", () => {
    const { result } = renderHook(() => useNotificationToasts());
    act(() => {
      result.current.push(make(1));
      result.current.push(make(2));
    });

    act(() => result.current.dismiss(make(1).id));

    expect(result.current.toasts.map((toast) => toast.title)).toEqual([
      "Notification 2",
    ]);
  });

  it("ignores dismissing a popup that is not there", () => {
    const { result } = renderHook(() => useNotificationToasts());
    act(() => result.current.push(make(1)));

    act(() => result.current.dismiss("not-there"));

    expect(result.current.toasts).toHaveLength(1);
  });

  it("keeps the same push and dismiss functions between renders, so a stream is never reopened", () => {
    const { result, rerender } = renderHook(() => useNotificationToasts());
    const { push, dismiss } = result.current;

    rerender();
    act(() => result.current.push(make(1)));

    expect(result.current.push).toBe(push);
    expect(result.current.dismiss).toBe(dismiss);
  });
});
