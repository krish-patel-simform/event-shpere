/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { authQueryKeys } from "@/src/features/auth";
import { speakerQueryKeys } from "@/src/features/speakers/hooks/useGetSpeakerList";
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

  it("is done as soon as the save is: it does not wait for the signed-in user to be read again", async () => {
    update.mockResolvedValue(SAVED);
    const { result, invalidate } = setup();
    // The refetch of /me never finishes.
    invalidate.mockReturnValue(new Promise(() => {}));

    await act(() => result.current.mutateAsync({ firstName: "Anaya" }));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: authQueryKeys.me });
  });

  describe("a speaker has ONE name: the speaker pages read it again when it changes here", () => {
    const outOfDate = (client: QueryClient, key: readonly unknown[]) =>
      client.getQueryState(key)?.isInvalidated;

    function withSpeakerPages() {
      const t = setup();
      for (const key of [
        speakerQueryKeys.list({ pageSize: 5 } as never),
        speakerQueryKeys.detail("ananya-rao"),
        speakerQueryKeys.own,
      ]) {
        t.client.setQueryData(key, {});
      }
      return t;
    }

    it.each([
      ["the first name", { firstName: "Anaya" }],
      ["the last name", { lastName: "Rao" }],
    ])("does so when %s is saved", async (_name, body) => {
      update.mockResolvedValue(SAVED);
      const { result, client } = withSpeakerPages();

      await act(() => result.current.mutateAsync(body));

      expect(outOfDate(client, speakerQueryKeys.detail("ananya-rao"))).toBe(
        true,
      );
      expect(outOfDate(client, speakerQueryKeys.own)).toBe(true);
      expect(
        outOfDate(client, speakerQueryKeys.list({ pageSize: 5 } as never)),
      ).toBe(true);
    });

    it("leaves them alone when only the contact details are saved", async () => {
      update.mockResolvedValue(SAVED);
      const { result, client } = withSpeakerPages();

      await act(() => result.current.mutateAsync({ city: "Mumbai" }));

      expect(outOfDate(client, speakerQueryKeys.detail("ananya-rao"))).toBe(
        false,
      );
      expect(outOfDate(client, speakerQueryKeys.own)).toBe(false);
    });

    it("leaves them alone when the save fails", async () => {
      update.mockRejectedValue(new ApiError(503, "CMS_UNAVAILABLE", "down"));
      const { result, client } = withSpeakerPages();

      await act(async () => {
        await result.current
          .mutateAsync({ firstName: "Anaya" })
          .catch(() => {});
      });

      expect(outOfDate(client, speakerQueryKeys.own)).toBe(false);
    });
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
