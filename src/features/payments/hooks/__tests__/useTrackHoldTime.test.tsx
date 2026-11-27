/** @jest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { useTrackHoldTime } from "../useTrackHoldTime";

const START = new Date("2027-03-13T09:00:00.000Z");
const endIn = (seconds: number) =>
  new Date(START.getTime() + seconds * 1000).toISOString();

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(START);
});
afterEach(() => jest.useRealTimers());

describe("useTrackHoldTime", () => {
  it("starts at the time left and counts down once a second", () => {
    const { result } = renderHook(() => useTrackHoldTime(endIn(90)));
    expect(result.current.secondsLeft).toBe(90);

    act(() => {
      jest.advanceTimersByTime(3000);
    });

    expect(result.current.secondsLeft).toBe(87);
    expect(result.current.ended).toBe(false);
  });

  it("stops at 0 (never negative) and calls onEnd exactly once", () => {
    const onEnd = jest.fn();
    const { result } = renderHook(() => useTrackHoldTime(endIn(2), onEnd));

    act(() => {
      jest.advanceTimersByTime(10_000);
    });

    expect(result.current.secondsLeft).toBe(0);
    expect(result.current.ended).toBe(true);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it("calls onEnd at once for a hold that already ended", () => {
    const onEnd = jest.fn();
    renderHook(() => useTrackHoldTime(endIn(-30), onEnd));
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it("does not restart or call onEnd again when the parent passes a new function on every render", () => {
    const calls: string[] = [];
    const { rerender } = renderHook(
      ({ tag }: { tag: string }) =>
        useTrackHoldTime(endIn(1), () => calls.push(tag)),
      { initialProps: { tag: "a" } },
    );
    rerender({ tag: "b" });
    rerender({ tag: "c" });

    act(() => {
      jest.advanceTimersByTime(5000);
    });
    rerender({ tag: "d" });

    expect(calls).toEqual(["c"]);
  });

  it("counts a new end time from scratch when the hold is extended, and can end again", () => {
    const onEnd = jest.fn();
    const { result, rerender } = renderHook(
      ({ end }: { end: string }) => useTrackHoldTime(end, onEnd),
      { initialProps: { end: endIn(1) } },
    );
    act(() => {
      jest.advanceTimersByTime(2000);
    });
    expect(onEnd).toHaveBeenCalledTimes(1);

    rerender({ end: endIn(60) });
    expect(result.current.secondsLeft).toBe(58);
    expect(result.current.ended).toBe(false);

    act(() => {
      jest.advanceTimersByTime(60_000);
    });
    expect(onEnd).toHaveBeenCalledTimes(2);
  });

  it("stops its timer when the page goes away", () => {
    const { unmount } = renderHook(() => useTrackHoldTime(endIn(60)));
    unmount();
    expect(jest.getTimerCount()).toBe(0);
  });
});
