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
import { GET, PATCH } from "../route";

// The cookie, session and rate limit mocks are in jest.route.setup.ts (loaded for every route test).
// Reading and saving the rows and turning them into the DTO is the service's job.
jest.mock("@/src/features/profile/server", () => ({
  profileService: { getMyProfile: jest.fn(), updateMyProfile: jest.fn() },
}));
const service = jest.mocked(profileService);

const PATH = "/api/me/profile";

const profile: ProfileDto = {
  firstName: "Meera",
  lastName: "Iyer",
  email: "meera.iyer@example.com",
  emailVerified: true,
  role: "user",
  phone: "+91 98765 43210",
  city: "Pune",
  postalCode: "411001",
  avatarUrl: null,
};

beforeEach(() => {
  resetRouteMocks();
  // An attendee: the one role that has phone, city, postal code and a photo.
  signInAs(users.user);
  service.getMyProfile.mockResolvedValue(profile);
  service.updateMyProfile.mockResolvedValue(profile);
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
    expect(service.getMyProfile).toHaveBeenCalledWith(users.user.id);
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

    expect(assertRateLimit).toHaveBeenCalledWith("user-read", users.user.id);
  });

  it("answers 429 with Retry-After when the read limit is reached", async () => {
    rateLimited();

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).not.toBeNull();
    expect(service.getMyProfile).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/me/profile", () => {
  const save = (data?: unknown) => call(PATCH, "PATCH", PATH, { body: data });

  it("saves the fields that were sent and answers the saved profile", async () => {
    const res = await save({
      firstName: "Meera",
      phone: "+919876543210",
      city: "Pune",
    });

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: profile });
    expect(service.updateMyProfile).toHaveBeenCalledTimes(1);
    expect(service.updateMyProfile).toHaveBeenCalledWith(users.user.id, {
      firstName: "Meera",
      phone: "+919876543210",
      city: "Pune",
    });
  });

  it("trims the text, and reads an empty contact detail as null (clear it)", async () => {
    await save({
      firstName: "  Meera ",
      phone: "",
      city: null,
      postalCode: "  ",
    });

    expect(service.updateMyProfile).toHaveBeenCalledWith(users.user.id, {
      firstName: "Meera",
      phone: null,
      city: null,
      postalCode: null,
    });
  });

  it("keeps the answer out of every cache", async () => {
    const res = await save({ firstName: "Meera" });

    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Cookie");
  });

  it("saves for the signed-in user, and refuses a user id in the body", async () => {
    const res = await save({ userId: users.admin.id, firstName: "Meera" });

    expect(res.status).toBe(400);
    expect(service.updateMyProfile).not.toHaveBeenCalled();
  });

  it.each([
    ["the email address", { email: "someone.else@example.com" }],
    ["the role", { role: "admin" }],
    ["the status", { status: "suspended" }],
    ["the id", { id: "6f7a8b9c-0d1e-4f2a-8b3c-4d5e6f7a8b9c" }],
  ])(
    "refuses %s in the body (400): it cannot be changed here",
    async (_name, extra) => {
      const res = await save({ firstName: "Meera", ...extra });

      expect(res.status).toBe(400);
      expect(service.updateMyProfile).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["no fields at all", {}],
    ["an empty first name", { firstName: "   " }],
    ["a first name over 100 characters", { firstName: "a".repeat(101) }],
    ["a phone number that is not one", { phone: "not a number" }],
    ["a city over 100 characters", { city: "a".repeat(101) }],
    ["a postal code over 20 characters", { postalCode: "1".repeat(21) }],
    ["a number as a name", { firstName: 42 }],
  ])("answers 400 for %s", async (_name, data) => {
    const res = await save(data);

    expect(res.status).toBe(400);
    expect(service.updateMyProfile).not.toHaveBeenCalled();
  });

  it("answers 400 for a body that is not JSON or is missing", async () => {
    const res = await save(undefined);

    expect(res.status).toBe(400);
    expect(service.updateMyProfile).not.toHaveBeenCalled();
  });

  it("refuses a guest (401) without asking the service", async () => {
    signInAs(null);

    const res = await save({ firstName: "Meera" });

    expect(res.status).toBe(401);
    expect(service.updateMyProfile).not.toHaveBeenCalled();
  });

  it("refuses a caller who may only look (PROFILE_VIEW without PROFILE_MANAGE): 403", async () => {
    signInAs(userWith(["PROFILE_VIEW"]));

    const res = await save({ firstName: "Meera" });

    expect(res.status).toBe(403);
    expect(service.updateMyProfile).not.toHaveBeenCalled();
  });

  it.each([
    ["an attendee", users.user],
    ["a speaker", users.speaker],
    ["an organizer", users.organizer],
    ["an admin", users.admin],
  ])("lets %s save their own profile", async (_name, who) => {
    signInAs(who);

    const res = await save({ firstName: "Meera" });

    expect(res.status).toBe(200);
    expect(service.updateMyProfile).toHaveBeenCalledWith(who.id, {
      firstName: "Meera",
    });
  });

  it("passes on the service's 404 when the account is gone", async () => {
    service.updateMyProfile.mockRejectedValue(
      new NotFoundError("Profile not found"),
    );

    const res = await save({ firstName: "Meera" });

    expect(res.status).toBe(404);
  });

  it("counts the caller against the write limit", async () => {
    await save({ firstName: "Meera" });

    expect(assertRateLimit).toHaveBeenCalledWith("user-write", users.user.id);
  });

  it("answers 429 when the write limit is reached, without saving", async () => {
    rateLimited();

    const res = await save({ firstName: "Meera" });

    expect(res.status).toBe(429);
    expect(service.updateMyProfile).not.toHaveBeenCalled();
  });
});

// Phone, city, postal code and the photo are an attendee's (PROFILE_PERSONAL_MANAGE). The page
// does not show them to anyone else, and the API says the same: it neither shows nor saves them.
describe("/api/me/profile: personal details belong to attendees only", () => {
  const others = [
    ["a speaker", users.speaker],
    ["an organizer", users.organizer],
    ["an admin", users.admin],
  ] as const;

  // A row that holds details anyway (an old test photo, a city saved before this rule).
  const withDetails: ProfileDto = {
    ...profile,
    avatarUrl: "https://res.cloudinary.com/demo/image/upload/c_fill/photo",
  };

  it("shows an attendee all of their details, photo included", async () => {
    service.getMyProfile.mockResolvedValue(withDetails);

    const res = await call(GET, "GET", PATH);

    expect(await body(res)).toEqual({ data: withDetails });
  });

  it.each(others)(
    "shows %s their name, email and role only: no phone, city, postal code or photo",
    async (_name, who) => {
      signInAs(who);
      service.getMyProfile.mockResolvedValue(withDetails);

      const res = await call(GET, "GET", PATH);

      const { data } = await body<{ data: ProfileDto }>(res);
      expect(data).toEqual({
        ...withDetails,
        phone: null,
        city: null,
        postalCode: null,
        avatarUrl: null,
      });
      // The rest of their profile is untouched.
      expect(data.firstName).toBe("Meera");
      expect(data.email).toBe("meera.iyer@example.com");
    },
  );

  it.each(others)(
    "hides the details in the answer to %s's own save too",
    async (_name, who) => {
      signInAs(who);
      service.updateMyProfile.mockResolvedValue(withDetails);

      const res = await call(PATCH, "PATCH", PATH, {
        body: { firstName: "Meera" },
      });

      expect(res.status).toBe(200);
      const { data } = await body<{ data: ProfileDto }>(res);
      expect(data).toMatchObject({
        phone: null,
        city: null,
        postalCode: null,
        avatarUrl: null,
      });
    },
  );

  it.each(others)("lets %s save their name", async (_name, who) => {
    signInAs(who);

    const res = await call(PATCH, "PATCH", PATH, {
      body: { firstName: "Meera", lastName: "Iyer" },
    });

    expect(res.status).toBe(200);
    expect(service.updateMyProfile).toHaveBeenCalledWith(who.id, {
      firstName: "Meera",
      lastName: "Iyer",
    });
  });

  it.each(others)(
    "refuses %s who sends a phone, city or postal code (403), and saves nothing",
    async (_name, who) => {
      for (const field of [
        { phone: "+919876543210" },
        { city: "Pune" },
        { postalCode: "411001" },
        // Clearing one is also a change to a detail they do not have.
        { phone: null },
        { city: "" },
      ]) {
        signInAs(who);

        const res = await call(PATCH, "PATCH", PATH, {
          body: { firstName: "Meera", ...field },
        });

        expect(res.status).toBe(403);
        expect((await body<{ error: { code: string } }>(res)).error.code).toBe(
          "PERSONAL_DETAILS_NOT_ALLOWED",
        );
      }
      expect(service.updateMyProfile).not.toHaveBeenCalled();
    },
  );

  it("lets an attendee save phone, city and postal code", async () => {
    const res = await call(PATCH, "PATCH", PATH, {
      body: { phone: "+919876543210", city: "Pune", postalCode: "411001" },
    });

    expect(res.status).toBe(200);
    expect(service.updateMyProfile).toHaveBeenCalledWith(users.user.id, {
      phone: "+919876543210",
      city: "Pune",
      postalCode: "411001",
    });
  });

  it("decides by the permission, not by the role's name", async () => {
    signInAs(userWith(["PROFILE_VIEW", "PROFILE_MANAGE"]));
    service.getMyProfile.mockResolvedValue(withDetails);

    const hidden = await call(GET, "GET", PATH);
    expect((await body<{ data: ProfileDto }>(hidden)).data.city).toBeNull();

    signInAs(
      userWith(["PROFILE_VIEW", "PROFILE_MANAGE", "PROFILE_PERSONAL_MANAGE"]),
    );
    const shown = await call(GET, "GET", PATH);
    expect((await body<{ data: ProfileDto }>(shown)).data.city).toBe("Pune");
  });
});
