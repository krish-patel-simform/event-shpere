/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { useHasPermission } from "@/src/features/auth";
import {
  useGetOwnSpeakerProfile,
  useUploadOwnSpeakerPhoto,
} from "@/src/features/speakers";
import { TEST_PROFILE } from "../../__fixtures__/profile";
import { profileApiService } from "../../api/profile-api.service";
import { useProfilePhoto } from "../useProfilePhoto";

// Only the permission hook is replaced: the real avatar hooks still use auth's query keys.
jest.mock("@/src/features/auth", () => ({
  ...jest.requireActual("@/src/features/auth"),
  useHasPermission: jest.fn(),
}));
// The speaker profile is a CMS-backed feature of its own: its two hooks are replaced here.
jest.mock("@/src/features/speakers", () => ({
  useGetOwnSpeakerProfile: jest.fn(),
  useUploadOwnSpeakerPhoto: jest.fn(),
}));
jest.mock("../../api/profile-api.service", () => ({
  profileApiService: { replaceMyAvatar: jest.fn(), removeMyAvatar: jest.fn() },
}));

const hasPermission = jest.mocked(useHasPermission);
const speakerProfile = jest.mocked(useGetOwnSpeakerProfile);
const uploadSpeakerPhoto = jest.mocked(useUploadOwnSpeakerPhoto);
const api = jest.mocked(profileApiService);

const ACCOUNT_PHOTO =
  "https://res.cloudinary.com/demo/image/upload/c_fill/mine";
const SPEAKER_PHOTO = "https://cms.example.test/uploads/speaker.png";
const file = new File([new Uint8Array([1, 2, 3])], "me.png", {
  type: "image/png",
});

/** The permissions of whoever is signed in. */
function grant(...codes: string[]) {
  hasPermission.mockImplementation((code) => codes.includes(code));
}

const speakerMutation = { mutateAsync: jest.fn() };

function setup(profile = { ...TEST_PROFILE, avatarUrl: ACCOUNT_PHOTO }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useProfilePhoto(profile), { wrapper });
}

beforeEach(() => {
  jest.resetAllMocks();
  speakerProfile.mockReturnValue({
    data: { photo: { url: SPEAKER_PHOTO } },
  } as unknown as ReturnType<typeof useGetOwnSpeakerProfile>);
  speakerMutation.mutateAsync.mockResolvedValue({ photo: {} });
  uploadSpeakerPhoto.mockReturnValue(
    speakerMutation as unknown as ReturnType<typeof useUploadOwnSpeakerPhoto>,
  );
});

describe("useProfilePhoto: an attendee", () => {
  beforeEach(() =>
    grant("PROFILE_VIEW", "PROFILE_MANAGE", "PROFILE_PERSONAL_MANAGE"),
  );

  it("gets their account photo, from their profile", () => {
    const { result } = setup();

    expect(result.current).toMatchObject({
      kind: "account",
      url: ACCOUNT_PHOTO,
    });
  });

  it("has no photo yet when the profile says none", () => {
    const { result } = setup({ ...TEST_PROFILE, avatarUrl: null as never });

    expect(result.current).toMatchObject({ kind: "account", url: null });
  });

  it("uploads and removes through the account photo API", async () => {
    api.replaceMyAvatar.mockResolvedValue({ avatarUrl: ACCOUNT_PHOTO });
    api.removeMyAvatar.mockResolvedValue({ avatarUrl: null });
    const { result } = setup();
    const photo = result.current;
    if (photo.kind !== "account") throw new Error("expected an account photo");

    await act(() => photo.upload(file));
    await act(() => photo.remove());

    expect(api.replaceMyAvatar.mock.calls[0]).toEqual([file]);
    expect(api.removeMyAvatar).toHaveBeenCalledTimes(1);
    expect(speakerMutation.mutateAsync).not.toHaveBeenCalled();
  });

  it("never asks the CMS for a speaker profile", () => {
    setup();

    expect(speakerProfile).toHaveBeenCalledWith({ enabled: false });
  });
});

describe("useProfilePhoto: a speaker", () => {
  beforeEach(() =>
    grant("PROFILE_VIEW", "PROFILE_MANAGE", "SPEAKER_MANAGE_OWN"),
  );

  it("gets their public speaker photo, from the speaker profile, not the account photo", () => {
    const { result } = setup();

    expect(result.current).toMatchObject({
      kind: "speaker",
      url: SPEAKER_PHOTO,
    });
  });

  it("asks for the speaker profile, and only for a speaker", () => {
    setup();

    expect(speakerProfile).toHaveBeenCalledWith({ enabled: true });
  });

  it("can upload or replace the photo, through the speaker profile, but has no remove", async () => {
    const { result } = setup();
    const photo = result.current;
    if (photo.kind !== "speaker") throw new Error("expected a speaker photo");

    await act(() => photo.upload(file));

    expect(speakerMutation.mutateAsync).toHaveBeenCalledWith(file);
    expect(api.replaceMyAvatar).not.toHaveBeenCalled();
    expect(photo).not.toHaveProperty("remove");
  });

  it("shows initials (no url) while the speaker profile loads", () => {
    speakerProfile.mockReturnValue({
      data: undefined,
      isLoading: true,
    } as unknown as ReturnType<typeof useGetOwnSpeakerProfile>);

    expect(setup().result.current).toMatchObject({
      kind: "speaker",
      url: null,
      isLoading: true,
    });
  });

  it("says when the photo is not known: loading, failed, and neither once it is read", () => {
    speakerProfile.mockReturnValue({
      data: undefined,
      isError: true,
    } as unknown as ReturnType<typeof useGetOwnSpeakerProfile>);
    expect(setup().result.current).toMatchObject({ isError: true });

    speakerProfile.mockReturnValue({
      data: { photo: { url: SPEAKER_PHOTO } },
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useGetOwnSpeakerProfile>);
    expect(setup().result.current).toMatchObject({
      isLoading: false,
      isError: false,
    });
  });

  it("shows initials when the speaker has no photo, or the CMS cannot be reached", () => {
    speakerProfile.mockReturnValue({
      data: { photo: null },
    } as unknown as ReturnType<typeof useGetOwnSpeakerProfile>);
    expect(setup().result.current).toMatchObject({
      kind: "speaker",
      url: null,
    });

    speakerProfile.mockReturnValue({
      data: undefined,
      isError: true,
    } as unknown as ReturnType<typeof useGetOwnSpeakerProfile>);
    expect(setup().result.current).toMatchObject({
      kind: "speaker",
      url: null,
    });
  });
});

describe("useProfilePhoto: an organizer or an admin", () => {
  it.each([
    [
      "an organizer",
      ["PROFILE_VIEW", "PROFILE_MANAGE", "ORGANIZER_PROFILE_MANAGE_OWN"],
    ],
    ["an admin", ["PROFILE_VIEW", "PROFILE_MANAGE", "USER_VIEW"]],
  ])("has no photo (%s)", (_name, permissions) => {
    grant(...permissions);

    const { result } = setup();

    expect(result.current).toEqual({ kind: "none" });
    expect(speakerProfile).toHaveBeenCalledWith({ enabled: false });
  });

  it("ignores a photo the profile happens to carry", () => {
    grant("PROFILE_VIEW", "PROFILE_MANAGE");

    const { result } = setup({ ...TEST_PROFILE, avatarUrl: ACCOUNT_PHOTO });

    expect(result.current).toEqual({ kind: "none" });
  });
});

describe("useProfilePhoto: edge cases", () => {
  it("decides by the permission, and prefers the account photo if someone had both", () => {
    grant("PROFILE_PERSONAL_MANAGE", "SPEAKER_MANAGE_OWN");

    const { result } = setup();

    expect(result.current.kind).toBe("account");
    expect(speakerProfile).toHaveBeenCalledWith({ enabled: false });
  });

  it("works before the profile has loaded (no url yet)", () => {
    grant("PROFILE_PERSONAL_MANAGE");
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useProfilePhoto(undefined), {
      wrapper,
    });

    expect(result.current).toMatchObject({ kind: "account", url: null });
  });
});
