import { NotFoundError } from "@/src/core/http";
import { assertRateLimit } from "@/src/core/http/rate-limit";
import type { ProfileDto } from "@/src/features/profile";
import { profileService } from "@/src/features/profile/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  userWith,
  users,
} from "../../../__fixtures__/route-test";
import { GET } from "../route";

// The cookie, session and rate limit mocks are in jest.route.setup.ts (loaded for every route test).
// Reading the rows and turning them into the DTO is the service's job.
jest.mock("@/src/features/profile/server", () => ({
  profileService: { getMyProfile: jest.fn() },
}));
const service = jest.mocked(profileService);

const PATH = "/api/me/profile";

const profile: ProfileDto = {
  firstName: "Meera",
  lastName: "Iyer",
  email: "meera.iyer@example.com",
  emailVerified: true,
  role: "organizer",
  phone: "+91 98765 43210",
  city: "Pune",
  postalCode: "411001",
  avatarUrl: null,
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.organizer);
  service.getMyProfile.mockResolvedValue(profile);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/me/profile", () => {
  it("answers the signed-in person's own details", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: profile });
  });

  it("keeps the answer out of every cache (email and phone are private)", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Cookie");
  });

  it("reads the signed-in user's id, never one from the request", async () => {
    await call(GET, "GET", PATH, { query: { userId: users.admin.id } });

    expect(service.getMyProfile).toHaveBeenCalledTimes(1);
    expect(service.getMyProfile).toHaveBeenCalledWith(users.organizer.id);
  });

  it("never lets a column the service returned by mistake out (password hash)", async () => {
    service.getMyProfile.mockResolvedValue({
      ...profile,
      passwordHash: "$argon2id$secret",
    } as ProfileDto);

    const res = await call(GET, "GET", PATH);

    expect(JSON.stringify(await body(res))).not.toContain("passwordHash");
  });

  it("refuses a guest (401) without asking the service", async () => {
    signInAs(null);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(401);
    expect(service.getMyProfile).not.toHaveBeenCalled();
  });

  it.each([
    ["an attendee", users.user],
    ["a speaker", users.speaker],
    ["an organizer", users.organizer],
    ["an admin", users.admin],
  ])("lets %s read their own profile (PROFILE_VIEW)", async (_name, who) => {
    signInAs(who);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(service.getMyProfile).toHaveBeenCalledWith(who.id);
  });

  it("refuses a caller without PROFILE_VIEW (403)", async () => {
    signInAs(userWith(["REGISTRATION_VIEW_OWN"]));

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
    expect(service.getMyProfile).not.toHaveBeenCalled();
  });

  it("passes on the service's 404 when the account is gone", async () => {
    service.getMyProfile.mockRejectedValue(
      new NotFoundError("Profile not found"),
    );

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(404);
  });

  it("counts the caller against the read limit", async () => {
    await call(GET, "GET", PATH);

    expect(assertRateLimit).toHaveBeenCalledWith(
      "user-read",
      users.organizer.id,
    );
  });

  it("answers 429 with Retry-After when the read limit is reached", async () => {
    rateLimited();

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).not.toBeNull();
    expect(service.getMyProfile).not.toHaveBeenCalled();
  });
});
