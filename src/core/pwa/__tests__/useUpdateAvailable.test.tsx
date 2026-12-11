/** @jest-environment jsdom */
import { useSerwist } from "@serwist/next/react";
import { act, renderHook } from "@testing-library/react";
import {
  APPLY_TIMEOUT_MS,
  UPDATE_CHECK_MS,
  useUpdateAvailable,
} from "../useUpdateAvailable";

jest.mock("@serwist/next/react", () => ({ useSerwist: jest.fn() }));

type Handler = (event: { isUpdate?: boolean }) => void;

/** Just enough of @serwist/window's Serwist: events in, messages out. */
class FakeSerwist {
  private listeners = new Map<string, Set<Handler>>();
  messageSkipWaiting = jest.fn();
  update = jest.fn(async () => undefined);
  addEventListener(type: string, handler: Handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(handler);
  }
  removeEventListener(type: string, handler: Handler) {
    this.listeners.get(type)?.delete(handler);
  }
  emit(type: string, event: { isUpdate?: boolean } = {}) {
    this.listeners.get(type)?.forEach((handler) => handler(event));
  }
  count(type: string) {
    return this.listeners.get(type)?.size ?? 0;
  }
}

let serwist: FakeSerwist;
const reload = jest.fn();

/** `navigator.serviceWorker` of jsdom does not exist: a fake with what the hook reads. */
function fakeRegistration(state: {
  waiting: boolean;
  controlled: boolean;
  /** A worker is active (it may not control this tab: a hard reload). */
  active: boolean;
}) {
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      controller: state.controlled ? {} : null,
      getRegistration: async () => ({
        waiting: state.waiting ? {} : null,
        active: state.active ? {} : null,
      }),
    },
  });
}

function setup(
  options: { waiting?: boolean; controlled?: boolean; active?: boolean } = {},
) {
  const controlled = options.controlled ?? true;
  fakeRegistration({
    waiting: options.waiting ?? false,
    controlled,
    active: options.active ?? controlled,
  });
  return renderHook(() => useUpdateAvailable({ reload }));
}

beforeEach(() => {
  jest.useFakeTimers();
  serwist = new FakeSerwist();
  reload.mockReset();
  jest.mocked(useSerwist).mockReturnValue({ serwist } as never);
  Object.defineProperty(navigator, "onLine", {
    configurable: true,
    value: true,
  });
});
afterEach(() => {
  jest.useRealTimers();
  Reflect.deleteProperty(navigator, "serviceWorker");
  Reflect.deleteProperty(navigator, "onLine");
});

const flush = () =>
  act(async () => void (await jest.advanceTimersByTimeAsync(0)));

describe("an update appears", () => {
  it("shows nothing until a new version is waiting", async () => {
    const { result } = setup();
    await flush();

    expect(result.current.updateReady).toBe(false);
  });

  it("is ready once the browser has installed a new version and it waits", async () => {
    const { result } = setup();

    act(() => serwist.emit("waiting"));

    expect(result.current.updateReady).toBe(true);
    expect(result.current.takenOver).toBe(false);
  });

  it("is ready when a new version was already waiting before this page looked (the event came too early)", async () => {
    const { result } = setup({ waiting: true, controlled: true });
    await flush();

    expect(result.current.updateReady).toBe(true);
  });

  it("is NOT ready for a waiting worker when nothing controls the page yet (a first install)", async () => {
    const { result } = setup({ waiting: true, controlled: false });
    await flush();

    expect(result.current.updateReady).toBe(false);
  });

  it("a first install taking control is not an update", async () => {
    // The tab loaded with no worker at all.
    const { result } = setup({ controlled: false, active: false });
    await flush();

    act(() => serwist.emit("controlling", { isUpdate: false }));

    expect(result.current.updateReady).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it("but the NEXT takeover in that tab is an update, even though Serwist still says isUpdate false", async () => {
    const { result } = setup({ controlled: false, active: false });
    await flush();
    act(() => serwist.emit("controlling", { isUpdate: false })); // the first install

    act(() => serwist.emit("controlling", { isUpdate: false })); // a new version, applied elsewhere

    expect(result.current.updateReady).toBe(true);
    expect(result.current.takenOver).toBe(true);
  });

  it("a tab loaded with a worker that did not control it (after a hard reload) still sees later takeovers as updates", async () => {
    const { result } = setup({ controlled: false, active: true });
    await flush();

    act(() => serwist.emit("controlling", { isUpdate: false }));

    expect(result.current.takenOver).toBe(true);
    expect(result.current.updateReady).toBe(true);
  });

  it("does nothing, and does not fail, without a worker (pnpm dev)", async () => {
    jest.mocked(useSerwist).mockReturnValue({ serwist: null } as never);
    fakeRegistration({ waiting: false, controlled: false, active: false });

    const { result } = renderHook(() => useUpdateAvailable({ reload }));
    await flush();
    await act(
      async () => void (await jest.advanceTimersByTimeAsync(UPDATE_CHECK_MS)),
    );

    expect(result.current.updateReady).toBe(false);
    expect(() => act(() => result.current.applyUpdate())).not.toThrow();
  });
});

describe("applying it (Refresh)", () => {
  it("never reloads by itself, however long an update waits", async () => {
    setup();
    act(() => serwist.emit("waiting"));

    await act(
      async () =>
        void (await jest.advanceTimersByTimeAsync(24 * 60 * 60 * 1000)),
    );

    expect(reload).not.toHaveBeenCalled();
    expect(serwist.messageSkipWaiting).not.toHaveBeenCalled();
  });

  it("Refresh tells the waiting version to take over, and reloads only when it has", async () => {
    const { result } = setup();
    act(() => serwist.emit("waiting"));

    act(() => result.current.applyUpdate());
    expect(serwist.messageSkipWaiting).toHaveBeenCalledTimes(1);
    expect(result.current.isApplying).toBe(true);
    expect(reload).not.toHaveBeenCalled(); // still the old files: wait for the takeover

    act(() => serwist.emit("controlling", { isUpdate: true }));

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("Refresh reloads even in a tab that was opened BEFORE the first install (Serwist says isUpdate false there)", async () => {
    // The bug: the takeover was ignored because isUpdate was false, so the page never reloaded.
    const { result } = setup({ controlled: false, active: false });
    await flush();
    act(() => serwist.emit("controlling", { isUpdate: false })); // the first install claims the tab
    act(() => serwist.emit("waiting")); // later, a new version waits

    act(() => result.current.applyUpdate());
    expect(reload).not.toHaveBeenCalled();
    act(() => serwist.emit("controlling", { isUpdate: false }));

    expect(serwist.messageSkipWaiting).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("reloads exactly once, even if the takeover is reported twice or Refresh is clicked twice", async () => {
    const { result } = setup();
    act(() => serwist.emit("waiting"));

    act(() => result.current.applyUpdate());
    act(() => result.current.applyUpdate());
    act(() => serwist.emit("controlling", { isUpdate: true }));
    act(() => serwist.emit("controlling", { isUpdate: true }));

    expect(serwist.messageSkipWaiting).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("if the new version never takes over, the button works again", async () => {
    const { result } = setup();
    act(() => serwist.emit("waiting"));
    act(() => result.current.applyUpdate());
    expect(result.current.isApplying).toBe(true);

    await act(
      async () => void (await jest.advanceTimersByTimeAsync(APPLY_TIMEOUT_MS)),
    );

    expect(result.current.isApplying).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    act(() => result.current.applyUpdate());
    expect(serwist.messageSkipWaiting).toHaveBeenCalledTimes(2);
  });
});

describe("another tab applied the update", () => {
  it("this tab runs old files under the new version: it is offered a Refresh too", async () => {
    const { result } = setup();

    act(() => serwist.emit("controlling", { isUpdate: true }));

    expect(result.current.updateReady).toBe(true);
    expect(result.current.takenOver).toBe(true);
    expect(reload).not.toHaveBeenCalled();
  });

  it("Refresh then just reloads: there is no waiting version left to tell", async () => {
    const { result } = setup();
    act(() => serwist.emit("controlling", { isUpdate: true }));

    act(() => result.current.applyUpdate());

    expect(serwist.messageSkipWaiting).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe("Later", () => {
  it("hides the prompt, and a newer version brings it back", async () => {
    const { result } = setup();
    act(() => serwist.emit("waiting"));

    act(() => result.current.dismiss());
    expect(result.current.updateReady).toBe(false);

    act(() => serwist.emit("waiting"));
    expect(result.current.updateReady).toBe(true);
  });
});

describe("looking for a new version", () => {
  it("asks every hour, for a tab that stays open", async () => {
    setup();

    await act(
      async () => void (await jest.advanceTimersByTimeAsync(UPDATE_CHECK_MS)),
    );
    expect(serwist.update).toHaveBeenCalledTimes(1);

    await act(
      async () => void (await jest.advanceTimersByTimeAsync(UPDATE_CHECK_MS)),
    );
    expect(serwist.update).toHaveBeenCalledTimes(2);
  });

  it("asks when the tab comes back into view, not when it goes away", async () => {
    setup();
    const visibility = jest.spyOn(document, "visibilityState", "get");

    visibility.mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(serwist.update).not.toHaveBeenCalled();

    visibility.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(serwist.update).toHaveBeenCalledTimes(1);
    visibility.mockRestore();
  });

  it("does not ask while the browser is offline", async () => {
    setup();
    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      value: false,
    });

    await act(
      async () => void (await jest.advanceTimersByTimeAsync(UPDATE_CHECK_MS)),
    );

    expect(serwist.update).not.toHaveBeenCalled();
  });

  it("a failed check is ignored", async () => {
    setup();
    serwist.update.mockRejectedValue(new Error("network"));

    // The check fails; nothing may throw or be left unhandled, and the next one still runs.
    await act(async () => {
      await jest.advanceTimersByTimeAsync(UPDATE_CHECK_MS);
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(UPDATE_CHECK_MS);
    });

    expect(serwist.update).toHaveBeenCalledTimes(2);
  });
});

describe("cleaning up", () => {
  it("stops listening and stops asking when the app goes away", async () => {
    const { unmount } = setup();
    expect(serwist.count("waiting")).toBe(1);
    expect(serwist.count("controlling")).toBe(1);

    unmount();
    await act(
      async () => void (await jest.advanceTimersByTimeAsync(UPDATE_CHECK_MS)),
    );

    expect(serwist.count("waiting")).toBe(0);
    expect(serwist.count("controlling")).toBe(0);
    expect(serwist.update).not.toHaveBeenCalled();
  });
});
