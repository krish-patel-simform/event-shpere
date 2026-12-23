import { assertRateLimit } from "@/src/core/http/rate-limit";
import { reportFailure } from "@/src/core/http/report-failure";
import type { MeDto } from "@/src/features/auth";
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
// Looking up the profile photo is the profile service's job.
jest.mock("@/src/features/profile/server", () => ({
  profileService: { getMyAvatarUrl: jest.fn() },
}));
const profile = jest.mocked(profileService);
// Reporting a handled failure is its own helper's job: here only that it is called is checked.
jest.mock("@/src/core/http/report-failure", () => ({
  reportFailure: jest.fn(),
}));

const PATH = "/api/auth/me";
const PHOTO = "https://res.cloudinary.com/demo/image/upload/c_fill/photo";

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.organizer);
  profile.getMyAvatarUrl.mockResolvedValue(null);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/auth/me", () => {
  it("answers who is signed in, with the role's permissions as a sorted list", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body<{ data: MeDto }>(res)).toEqual({
      data: {
        id: users.organizer.id,
        firstName: users.organizer.firstName,
        lastName: users.organizer.lastName,
        email: users.organizer.email,
        role: "organizer",
        permissions: [...users.organizer.permissions].sort(),
        avatarUrl: null,
      },
    });
  });

  describe("the profile photo (for the top bar): only an attendee has one", () => {
    beforeEach(() => signInAs(users.user));

    it("answers the attendee's photo URL", async () => {
      profile.getMyAvatarUrl.mockResolvedValue(PHOTO);

      const res = await call(GET, "GET", PATH);

      expect((await body<{ data: MeDto }>(res)).data.avatarUrl).toBe(PHOTO);
    });

    it("looks it up for the signed-in user only", async () => {
      await call(GET, "GET", PATH);

      expect(profile.getMyAvatarUrl).toHaveBeenCalledTimes(1);
      expect(profile.getMyAvatarUrl).toHaveBeenCalledWith(users.user.id);
    });

    it.each([
      ["a speaker", users.speaker],
      ["an organizer", users.organizer],
      ["an admin", users.admin],
    ])(
      "does not even look it up for %s, and answers no photo whatever is stored",
      async (_name, who) => {
        signInAs(who);
        profile.getMyAvatarUrl.mockResolvedValue(PHOTO);

        const res = await call(GET, "GET", PATH);

        expect(res.status).toBe(200);
        expect((await body<{ data: MeDto }>(res)).data.avatarUrl).toBeNull();
        expect(profile.getMyAvatarUrl).not.toHaveBeenCalled();
      },
    );

    it("answers no photo, and still who is signed in, when the lookup fails, and reports the failure", async () => {
      const failure = new Error("database is down");
      profile.getMyAvatarUrl.mockRejectedValue(failure);

      const res = await call(GET, "GET", PATH);

      expect(res.status).toBe(200);
      const { data } = await body<{ data: MeDto }>(res);
      expect(data.avatarUrl).toBeNull();
      expect(data.id).toBe(users.user.id);
      expect(reportFailure).toHaveBeenCalledWith(
        "[auth] profile photo not read for /me:",
        failure,
      );
    });

    it("is not looked up for a guest", async () => {
      signInAs(null);

      await call(GET, "GET", PATH);

      expect(profile.getMyAvatarUrl).not.toHaveBeenCalled();
    });
  });

  it("keeps the answer out of every cache (it carries the email and permissions)", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Cookie");
  });

  it("sorts the permissions whatever order the session holds them in", async () => {
    signInAs(userWith(["POLL_VOTE", "EVENT_CREATE", "PROFILE_VIEW"]));

    const res = await call(GET, "GET", PATH);

    expect((await body<{ data: MeDto }>(res)).data.permissions).toEqual([
      "EVENT_CREATE",
      "POLL_VOTE",
      "PROFILE_VIEW",
    ]);
  });

  it("answers no session internals (session id)", async () => {
    const res = await call(GET, "GET", PATH);

    expect(await res.text()).not.toContain(users.organizer.sessionId);
  });

  it("refuses a guest (401)", async () => {
    signInAs(null);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(401);
    expect((await body(res)).error?.code).toBe("UNAUTHENTICATED");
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
    expect(res.headers.get("retry-after")).toBe("30");
  });
});
