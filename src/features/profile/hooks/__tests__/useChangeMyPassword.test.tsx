/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { VALID_PASSWORD } from "../../__fixtures__/profile";
import { profileApiService } from "../../api/profile-api.service";
import { useChangeMyPassword } from "../useChangeMyPassword";

jest.mock("../../api/profile-api.service", () => ({
  profileApiService: { changeMyPassword: jest.fn() },
}));
const change = jest.mocked(profileApiService.changeMyPassword);

const values = {
  currentPassword: "Old!Passw0rd",
  newPassword: VALID_PASSWORD,
  confirmPassword: VALID_PASSWORD,
};

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, ...renderHook(() => useChangeMyPassword(), { wrapper }) };
}

/** The typed passwords must not be found anywhere in what React Query keeps. */
function remembered(client: QueryClient): string {
  return JSON.stringify([
    client.getMutationCache().getAll(),
    client.getQueryCache().getAll(),
  ]);
}

beforeEach(() => change.mockReset());

describe("useChangeMyPassword", () => {
  it("sends the three values, and answers how many other sign-ins ended", async () => {
    change.mockResolvedValue({ otherSessionsSignedOut: 2 });
    const { result } = setup();

    const answer = await act(() => result.current.changeMyPassword(values));

    expect(change).toHaveBeenCalledTimes(1);
    // The body only: React Query's own context is not passed on.
    expect(change.mock.calls[0]).toEqual([values]);
    expect(answer).toEqual({ otherSessionsSignedOut: 2 });
  });

  it("keeps no password in React Query's memory once the change is done", async () => {
    change.mockResolvedValue({ otherSessionsSignedOut: 0 });
    const { result, client } = setup();

    await act(() => result.current.changeMyPassword(values));

    await waitFor(() =>
      expect(client.getMutationCache().getAll()).toHaveLength(0),
    );
    expect(remembered(client)).not.toContain("Old!Passw0rd");
    expect(remembered(client)).not.toContain(VALID_PASSWORD);
    expect(client.getQueryCache().getAll()).toHaveLength(0);
  });

  it("hands the error back with its field errors, for the form to show, and keeps no password then either", async () => {
    change.mockRejectedValue(
      new ApiError(
        400,
        "VALIDATION_ERROR",
        "Your current password is incorrect",
        { currentPassword: ["Your current password is incorrect"] },
      ),
    );
    const { result, client } = setup();

    const error = await act(() =>
      result.current.changeMyPassword(values).catch((e: unknown) => e),
    );

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).fieldErrors.currentPassword).toEqual([
      "Your current password is incorrect",
    ]);
    await waitFor(() =>
      expect(client.getMutationCache().getAll()).toHaveLength(0),
    );
    expect(remembered(client)).not.toContain("Old!Passw0rd");
  });

  it("says it is busy while the request runs", async () => {
    let finish: (value: { otherSessionsSignedOut: number }) => void = () => {};
    change.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { result } = setup();
    expect(result.current.isPending).toBe(false);

    let pending: Promise<unknown> = Promise.resolve();
    act(() => {
      pending = result.current.changeMyPassword(values);
    });
    await waitFor(() => expect(result.current.isPending).toBe(true));

    await act(async () => {
      finish({ otherSessionsSignedOut: 0 });
      await pending;
    });
    await waitFor(() => expect(result.current.isPending).toBe(false));
  });
});
