import { apiRequest } from "../../../../core/api-client/base-api.service";
import { profileResponseSchema } from "../../schemas/profile.schemas";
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

describe("profileApiService.getMyProfile", () => {
  it("GETs /me/profile, with no user id, and parses the answer with the response schema", () => {
    void profileApiService.getMyProfile();

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "GET", url: "/me/profile" },
      profileResponseSchema,
    );
  });
});
