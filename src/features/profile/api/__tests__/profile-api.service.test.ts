import { apiRequest } from "../../../../core/api-client/base-api.service";
import {
  avatarResponseSchema,
  changePasswordResponseSchema,
  profileResponseSchema,
} from "../../schemas/profile.schemas";
import {
  AVATAR_UPLOAD_TIMEOUT_MS,
  profileApiService,
} from "../profile-api.service";

jest.mock("../../../../core/api-client/base-api.service", () => ({
  apiRequest: jest.fn(),
}));

beforeEach(() => jest.clearAllMocks());

describe("profileApiService.updateMyProfile", () => {
  it("PATCHes /me/profile with the body (no user id, no email) and parses the saved profile", () => {
    void profileApiService.updateMyProfile({
      firstName: "Meera",
      phone: null,
    });

    expect(apiRequest).toHaveBeenCalledWith(
      {
        method: "PATCH",
        url: "/me/profile",
        data: { firstName: "Meera", phone: null },
      },
      profileResponseSchema,
    );
  });
});

describe("profileApiService: the profile photo", () => {
  it("replaceMyAvatar POSTs the file itself as the body, with its own type, and a longer timeout", () => {
    const file = new File([new Uint8Array([1, 2, 3])], "me.png", {
      type: "image/png",
    });

    void profileApiService.replaceMyAvatar(file);

    expect(apiRequest).toHaveBeenCalledWith(
      {
        method: "POST",
        url: "/me/profile/avatar",
        // The file as it is: not wrapped in a form, so the server can stream it on.
        data: file,
        headers: { "Content-Type": "image/png" },
        timeout: AVATAR_UPLOAD_TIMEOUT_MS,
      },
      avatarResponseSchema,
    );
    expect(AVATAR_UPLOAD_TIMEOUT_MS).toBeGreaterThan(15_000);
  });

  it("replaceMyAvatar sends no user id", () => {
    const file = new File([new Uint8Array([1])], "me.jpg", {
      type: "image/jpeg",
    });

    void profileApiService.replaceMyAvatar(file);

    expect(
      JSON.stringify(jest.mocked(apiRequest).mock.calls.at(-1)?.[0].url),
    ).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/);
  });

  it("removeMyAvatar DELETEs /me/profile/avatar and parses where the photo is now", () => {
    void profileApiService.removeMyAvatar();

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "DELETE", url: "/me/profile/avatar" },
      avatarResponseSchema,
    );
  });
});

describe("profileApiService.changeMyPassword", () => {
  it("PATCHes /me/password with the three values (no user id) and parses how many sign-ins ended", () => {
    const values = {
      currentPassword: "Old!Passw0rd",
      newPassword: "Str0ng!Passw0rd",
      confirmPassword: "Str0ng!Passw0rd",
    };

    void profileApiService.changeMyPassword(values);

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "PATCH", url: "/me/password", data: values },
      changePasswordResponseSchema,
    );
  });
});

describe("profileApiService.getMyProfile", () => {
  it("GETs /me/profile, with no user id, and parses the answer with the response schema", () => {
    void profileApiService.getMyProfile();

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "GET", url: "/me/profile" },
      profileResponseSchema,
    );
  });
});
