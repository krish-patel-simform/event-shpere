import { apiRequest } from "../../../../core/api-client/base-api.service";
import { profileResponseSchema } from "../../schemas/profile.schemas";
import { profileApiService } from "../profile-api.service";

jest.mock("../../../../core/api-client/base-api.service", () => ({
  apiRequest: jest.fn(),
}));

beforeEach(() => jest.clearAllMocks());

describe("profileApiService.getMyProfile", () => {
  it("GETs /me/profile, with no user id, and parses the answer with the response schema", () => {
    void profileApiService.getMyProfile();

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "GET", url: "/me/profile" },
      profileResponseSchema,
    );
  });
});
