import { apiRequest } from "../../../../core/api-client/base-api.service";
import {
  changePasswordResponseSchema,
  profileResponseSchema,
} from "../../schemas/profile.schemas";
import { profileApiService } from "../profile-api.service";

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
