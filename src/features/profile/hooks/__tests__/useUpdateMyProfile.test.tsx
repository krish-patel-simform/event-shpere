/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { authQueryKeys } from "@/src/features/auth";
import { TEST_PROFILE } from "../../__fixtures__/profile";
import { profileApiService } from "../../api/profile-api.service";
import { profileQueryKeys } from "../profile-cache";
import { useUpdateMyProfile } from "../useUpdateMyProfile";

jest.mock("../../api/profile-api.service", () => ({
  profileApiService: { updateMyProfile: jest.fn() },
}));
const update = jest.mocked(profileApiService.updateMyProfile);

const SAVED = { ...TEST_PROFILE, firstName: "Anaya" };

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const invalidate = jest.spyOn(client, "invalidateQueries");
  client.setQueryData(profileQueryKeys.me, TEST_PROFILE);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return {
    client,
    invalidate,
    ...renderHook(() => useUpdateMyProfile(), { wrapper }),
  };
}

beforeEach(() => update.mockReset());

describe("useUpdateMyProfile", () => {
  it("sends the body, then shows the saved profile at once and reads the signed-in user again (the top bar's name)", async () => {
    update.mockResolvedValue(SAVED);
    const { result, client, invalidate } = setup();

    await act(() => result.current.mutateAsync({ firstName: "Anaya" }));

    expect(update).toHaveBeenCalledWith({ firstName: "Anaya" });
    expect(client.getQueryData(profileQueryKeys.me)).toEqual(SAVED);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: authQueryKeys.me });
  });

  it("changes nothing in the cache when the save fails", async () => {
    update.mockRejectedValue(new ApiError(500, "SERVER", "boom"));
    const { result, client, invalidate } = setup();

    await act(async () => {
      await result.current.mutateAsync({ firstName: "Anaya" }).catch(() => {});
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(client.getQueryData(profileQueryKeys.me)).toEqual(TEST_PROFILE);
    expect(invalidate).not.toHaveBeenCalled();
  });
});
