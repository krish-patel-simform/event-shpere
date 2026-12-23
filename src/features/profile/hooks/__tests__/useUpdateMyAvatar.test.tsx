/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { authQueryKeys } from "@/src/features/auth";
import { TEST_PROFILE } from "../../__fixtures__/profile";
import { profileApiService } from "../../api/profile-api.service";
import { profileQueryKeys } from "../profile-cache";
import { useRemoveMyAvatar, useReplaceMyAvatar } from "../useUpdateMyAvatar";

jest.mock("../../api/profile-api.service", () => ({
  profileApiService: { replaceMyAvatar: jest.fn(), removeMyAvatar: jest.fn() },
}));
const api = jest.mocked(profileApiService);

const PHOTO = "https://res.cloudinary.com/demo/image/upload/c_fill/photo";
const file = new File([new Uint8Array([1, 2, 3])], "me.png", {
  type: "image/png",
});

function setup<T>(useHook: () => T, cachedProfile = true) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const invalidate = jest.spyOn(client, "invalidateQueries");
  if (cachedProfile) client.setQueryData(profileQueryKeys.me, TEST_PROFILE);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, invalidate, ...renderHook(useHook, { wrapper }) };
}

beforeEach(() => jest.resetAllMocks());

describe("useReplaceMyAvatar", () => {
  it("sends the file only, and answers where the photo is now", async () => {
    api.replaceMyAvatar.mockResolvedValue({ avatarUrl: PHOTO });
    const { result } = setup(useReplaceMyAvatar);

    const answer = await act(() => result.current.mutateAsync(file));

    // The file only: React Query's own context is not passed on.
    expect(api.replaceMyAvatar.mock.calls[0]).toEqual([file]);
    expect(answer).toEqual({ avatarUrl: PHOTO });
  });

  it("shows the new photo on the profile page at once, changing nothing else there", async () => {
    api.replaceMyAvatar.mockResolvedValue({ avatarUrl: PHOTO });
    const { result, client } = setup(useReplaceMyAvatar);

    await act(() => result.current.mutateAsync(file));

    expect(client.getQueryData(profileQueryKeys.me)).toEqual({
      ...TEST_PROFILE,
      avatarUrl: PHOTO,
    });
  });

  it("reads the signed-in user again, so the top bar shows the new photo too", async () => {
    api.replaceMyAvatar.mockResolvedValue({ avatarUrl: PHOTO });
    const { result, invalidate } = setup(useReplaceMyAvatar);

    await act(() => result.current.mutateAsync(file));

    expect(invalidate).toHaveBeenCalledWith({ queryKey: authQueryKeys.me });
  });

  it("is done as soon as the upload is: it does not wait for the signed-in user to be read again", async () => {
    api.replaceMyAvatar.mockResolvedValue({ avatarUrl: PHOTO });
    const { result, invalidate } = setup(useReplaceMyAvatar);
    // The refetch of /me never finishes.
    invalidate.mockReturnValue(new Promise(() => {}));

    await act(() => result.current.mutateAsync(file));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: authQueryKeys.me });
  });

  it("does not invent a profile in the cache when the page never loaded one", async () => {
    api.replaceMyAvatar.mockResolvedValue({ avatarUrl: PHOTO });
    const { result, client } = setup(useReplaceMyAvatar, false);

    await act(() => result.current.mutateAsync(file));

    expect(client.getQueryData(profileQueryKeys.me)).toBeUndefined();
  });

  it("changes nothing in either cache when the photo is refused", async () => {
    api.replaceMyAvatar.mockRejectedValue(
      new ApiError(400, "VALIDATION_ERROR", "Use a JPEG, PNG or WebP image."),
    );
    const { result, client, invalidate } = setup(useReplaceMyAvatar);

    const error = await act(() =>
      result.current.mutateAsync(file).catch((e: unknown) => e),
    );

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toBe("Use a JPEG, PNG or WebP image.");
    expect(client.getQueryData(profileQueryKeys.me)).toEqual(TEST_PROFILE);
    expect(invalidate).not.toHaveBeenCalled();
  });
});

describe("useRemoveMyAvatar", () => {
  it("takes the photo off the profile page at once", async () => {
    api.removeMyAvatar.mockResolvedValue({ avatarUrl: null });
    const { result, client } = setup(useRemoveMyAvatar);
    client.setQueryData(profileQueryKeys.me, {
      ...TEST_PROFILE,
      avatarUrl: PHOTO,
    });

    await act(() => result.current.mutateAsync());

    expect(client.getQueryData(profileQueryKeys.me)).toEqual({
      ...TEST_PROFILE,
      avatarUrl: null,
    });
  });

  it("reads the signed-in user again, so the top bar goes back to initials", async () => {
    api.removeMyAvatar.mockResolvedValue({ avatarUrl: null });
    const { result, invalidate } = setup(useRemoveMyAvatar);

    await act(() => result.current.mutateAsync());

    expect(invalidate).toHaveBeenCalledWith({ queryKey: authQueryKeys.me });
  });

  it("changes nothing when removing fails", async () => {
    api.removeMyAvatar.mockRejectedValue(new ApiError(500, "SERVER", "boom"));
    const { result, client, invalidate } = setup(useRemoveMyAvatar);
    client.setQueryData(profileQueryKeys.me, {
      ...TEST_PROFILE,
      avatarUrl: PHOTO,
    });

    await act(() => result.current.mutateAsync().catch(() => undefined));

    expect(
      client.getQueryData<{ avatarUrl: string }>(profileQueryKeys.me),
    ).toMatchObject({ avatarUrl: PHOTO });
    expect(invalidate).not.toHaveBeenCalled();
  });
});
