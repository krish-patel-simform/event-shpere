/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import {
  restoreForOfflineStart,
  startPersonalPersistence,
  wipePersonalData,
} from "../personal-persistence";
import type { PersistRule } from "../query-persistence";
import { usePersistPersonalData } from "../usePersistPersonalData";

jest.mock("../personal-persistence", () => ({
  startPersonalPersistence: jest.fn(async () => undefined),
  restoreForOfflineStart: jest.fn(async () => null),
  wipePersonalData: jest.fn(async () => undefined),
}));
const start = jest.mocked(startPersonalPersistence);
const restore = jest.mocked(restoreForOfflineStart);
const wipe = jest.mocked(wipePersonalData);

const rules: readonly PersistRule[] = [];
const queryClient = new QueryClient();
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

const base = {
  userId: null as string | null,
  signedOut: false,
  openedOffline: false,
  onRestoredOffline: jest.fn(),
  rules,
};

beforeEach(() => jest.clearAllMocks());

describe("usePersistPersonalData", () => {
  it("starts keeping a user's data once someone is known to be signed in", async () => {
    renderHook(() => usePersistPersonalData({ ...base, userId: "u1" }), {
      wrapper,
    });

    await waitFor(() =>
      expect(start).toHaveBeenCalledWith({
        queryClient,
        rules,
        userId: "u1",
      }),
    );
  });

  it("does nothing while nobody is known", () => {
    renderHook(() => usePersistPersonalData(base), { wrapper });

    expect(start).not.toHaveBeenCalled();
    expect(wipe).not.toHaveBeenCalled();
    expect(restore).not.toHaveBeenCalled();
  });

  it("starts again for a different user when the signed-in user changes", async () => {
    const { rerender } = renderHook(
      ({ userId }) => usePersistPersonalData({ ...base, userId }),
      { wrapper, initialProps: { userId: "u1" } },
    );
    await waitFor(() => expect(start).toHaveBeenCalledTimes(1));

    rerender({ userId: "u2" });

    await waitFor(() => expect(start).toHaveBeenCalledTimes(2));
    expect(start).toHaveBeenLastCalledWith(
      expect.objectContaining({ userId: "u2" }),
    );
  });

  it("deletes what was kept when the server says nobody is signed in, without emptying the page", async () => {
    renderHook(() => usePersistPersonalData({ ...base, signedOut: true }), {
      wrapper,
    });

    await waitFor(() =>
      expect(wipe).toHaveBeenCalledWith({
        queryClient,
        clearMemory: false,
        resetPublicLists: "ifHadData",
      }),
    );
  });

  describe("opened with no connection and nobody known", () => {
    it("brings back the person the device remembers, then tells the caller to ask the server again", async () => {
      restore.mockResolvedValue("u1");
      const onRestoredOffline = jest.fn();

      renderHook(
        () =>
          usePersistPersonalData({
            ...base,
            openedOffline: true,
            onRestoredOffline,
          }),
        { wrapper },
      );

      await waitFor(() => expect(onRestoredOffline).toHaveBeenCalledTimes(1));
      expect(restore).toHaveBeenCalledWith({ queryClient, rules });
    });

    it("does not call back when the device remembers nobody", async () => {
      restore.mockResolvedValue(null);
      const onRestoredOffline = jest.fn();

      renderHook(
        () =>
          usePersistPersonalData({
            ...base,
            openedOffline: true,
            onRestoredOffline,
          }),
        { wrapper },
      );

      await waitFor(() => expect(restore).toHaveBeenCalled());
      expect(onRestoredOffline).not.toHaveBeenCalled();
    });

    it("does not restore when the server already told us who is signed in", () => {
      renderHook(
        () =>
          usePersistPersonalData({
            ...base,
            userId: "u1",
            openedOffline: true,
          }),
        { wrapper },
      );

      expect(restore).not.toHaveBeenCalled();
    });

    it("does not call back after the component went away", async () => {
      let finish: (id: string | null) => void = () => undefined;
      restore.mockReturnValue(new Promise((resolve) => (finish = resolve)));
      const onRestoredOffline = jest.fn();

      const { unmount } = renderHook(
        () =>
          usePersistPersonalData({
            ...base,
            openedOffline: true,
            onRestoredOffline,
          }),
        { wrapper },
      );
      unmount();
      finish("u1");
      await Promise.resolve();

      expect(onRestoredOffline).not.toHaveBeenCalled();
    });
  });
});
