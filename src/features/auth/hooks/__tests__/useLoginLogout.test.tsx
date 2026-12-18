/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { wipePersonalData } from "@/src/core/pwa/personal-persistence";
import { detachThisPushDevice } from "@/src/core/pwa/push-device";
import { authApiService } from "../../api/auth-api.service";
import { useLogin } from "../useLogin";
import { useLogout } from "../useLogout";

jest.mock("@/src/core/pwa/personal-persistence", () => ({
  wipePersonalData: jest.fn(async () => undefined),
}));
jest.mock("@/src/core/pwa/push-device", () => ({
  detachThisPushDevice: jest.fn(async () => undefined),
}));
jest.mock("../../api/auth-api.service", () => ({
  authApiService: { login: jest.fn(), logout: jest.fn() },
}));
const detach = jest.mocked(detachThisPushDevice);
const wipe = jest.mocked(wipePersonalData);
const api = jest.mocked(authApiService);

const queryClient = new QueryClient();
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

beforeEach(() => {
  jest.clearAllMocks();
  wipe.mockResolvedValue(undefined);
});

describe("useLogout", () => {
  it("deletes the user's data (memory and device) once the server ended the session", async () => {
    api.logout.mockResolvedValue(undefined);
    const { result } = renderHook(() => useLogout(), { wrapper });

    await act(() => result.current.mutateAsync());

    expect(wipe).toHaveBeenCalledWith({ queryClient });
  });

  it("is not 'done' until the stored copy is gone (the app moves on to the login screen only then)", async () => {
    api.logout.mockResolvedValue(undefined);
    let finishWipe: () => void = () => undefined;
    wipe.mockReturnValue(
      new Promise<void>((resolve) => (finishWipe = resolve)),
    );
    const { result } = renderHook(() => useLogout(), { wrapper });

    act(() => result.current.mutate());
    await waitFor(() => expect(wipe).toHaveBeenCalled());
    expect(result.current.isSuccess).toBe(false);

    await act(async () => finishWipe());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });

  it("deletes nothing when the logout fails: the person is still signed in", async () => {
    api.logout.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useLogout(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync().catch(() => undefined);
    });

    expect(wipe).not.toHaveBeenCalled();
  });

  it("removes this browser's push device BEFORE ending the session (afterwards the server would answer 401)", async () => {
    const order: string[] = [];
    detach.mockImplementation(async () => void order.push("detach"));
    api.logout.mockImplementation(async () => void order.push("logout"));
    const { result } = renderHook(() => useLogout(), { wrapper });

    await act(() => result.current.mutateAsync());

    expect(order).toEqual(["detach", "logout"]);
  });
});

describe("useLogin", () => {
  it("deletes what was kept for whoever was signed in before, so the new person finds nothing of it", async () => {
    api.login.mockResolvedValue({
      id: "u2",
      firstName: "Bob",
      lastName: "B",
      email: "b@example.com",
      role: "user",
    });
    const { result } = renderHook(() => useLogin(), { wrapper });

    await act(() =>
      result.current.mutateAsync({ email: "b@example.com", password: "pw" }),
    );

    expect(wipe).toHaveBeenCalledWith({
      queryClient,
      resetPublicLists: "ifHadData",
    });
  });

  it("deletes nothing when the login fails", async () => {
    api.login.mockRejectedValue(new Error("wrong password"));
    const { result } = renderHook(() => useLogin(), { wrapper });

    await act(async () => {
      await result.current
        .mutateAsync({ email: "b@example.com", password: "bad" })
        .catch(() => undefined);
    });

    expect(wipe).not.toHaveBeenCalled();
  });
});
