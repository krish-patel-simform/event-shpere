/** @jest-environment jsdom */
import { act, renderHook, waitFor } from "@testing-library/react";
import { useRefresh } from "../use-refresh";

/** A read that finishes when the test says so. */
function deferred() {
  let finish!: () => void;
  let fail!: () => void;
  const promise = new Promise<void>((resolve, reject) => {
    finish = resolve;
    fail = () => reject(new Error("failed"));
  });
  return { promise, finish, fail };
}

describe("useRefresh", () => {
  it("is not refreshing until asked", () => {
    const { result } = renderHook(() => useRefresh([jest.fn()]));
    expect(result.current.refreshing).toBe(false);
  });

  it("asks every read again and stays refreshing until all of them answered", async () => {
    const first = deferred();
    const second = deferred();
    const a = jest.fn(() => first.promise);
    const b = jest.fn(() => second.promise);
    const { result } = renderHook(() => useRefresh([a, b]));

    act(() => result.current.refresh());

    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    expect(result.current.refreshing).toBe(true);

    await act(async () => first.finish());
    expect(result.current.refreshing).toBe(true);

    await act(async () => second.finish());
    await waitFor(() => expect(result.current.refreshing).toBe(false));
  });

  it("stops refreshing even when a read fails", async () => {
    const read = deferred();
    const { result } = renderHook(() => useRefresh([() => read.promise]));

    act(() => result.current.refresh());
    await act(async () => read.fail());

    await waitFor(() => expect(result.current.refreshing).toBe(false));
  });

  it("ignores a second click while a refresh is running", () => {
    const read = deferred();
    const refetch = jest.fn(() => read.promise);
    const { result } = renderHook(() => useRefresh([refetch]));

    act(() => result.current.refresh());
    act(() => result.current.refresh());

    expect(refetch).toHaveBeenCalledTimes(1);
  });
});
