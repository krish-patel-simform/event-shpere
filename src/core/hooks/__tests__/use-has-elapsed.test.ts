/** @jest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { useHasElapsed } from "../use-has-elapsed";

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe("useHasElapsed", () => {
  it("is false when nothing is being waited for", () => {
    const { result } = renderHook(() => useHasElapsed(null, 1000));

    act(() => jest.advanceTimersByTime(5000));

    expect(result.current).toBe(false);
  });

  it("turns true once the time has passed since the wait began, and not a moment before", () => {
    // Captured ONCE: a Date.now() inside the callback would be a new start time on every render.
    const began = Date.now();
    const { result } = renderHook(() => useHasElapsed(began, 1000));
    expect(result.current).toBe(false);

    act(() => jest.advanceTimersByTime(999));
    expect(result.current).toBe(false);

    act(() => jest.advanceTimersByTime(1));
    expect(result.current).toBe(true);
  });

  it("counts from when the wait began, not from when the component rendered", () => {
    const began = Date.now() - 4000; // already waiting for 4 s
    const { result } = renderHook(() => useHasElapsed(began, 5000));

    act(() => jest.advanceTimersByTime(999));
    expect(result.current).toBe(false);

    act(() => jest.advanceTimersByTime(1));
    expect(result.current).toBe(true);
  });

  it("is true at once when the wait began longer ago than the limit", () => {
    const { result } = renderHook(() => useHasElapsed(Date.now() - 9000, 1000));

    act(() => jest.advanceTimersByTime(0));

    expect(result.current).toBe(true);
  });

  it("goes back to false when the wait ends, and a NEW wait starts counting from zero", () => {
    const first = Date.now();
    const { result, rerender } = renderHook(
      ({ since }: { since: number | null }) => useHasElapsed(since, 1000),
      { initialProps: { since: first as number | null } },
    );
    act(() => jest.advanceTimersByTime(1000));
    expect(result.current).toBe(true);

    rerender({ since: null });
    expect(result.current).toBe(false);

    rerender({ since: Date.now() });
    expect(result.current).toBe(false);
    act(() => jest.advanceTimersByTime(1000));
    expect(result.current).toBe(true);
  });
});
