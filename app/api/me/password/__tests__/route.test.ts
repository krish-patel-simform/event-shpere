import {
  NotFoundError,
  RateLimitError,
  ValidationError,
} from "@/src/core/http";
import { assertRateLimit } from "@/src/core/http/rate-limit";
import { passwordChangeService } from "@/src/features/profile/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  userWith,
  users,
} from "../../../__fixtures__/route-test";
import { PATCH } from "../route";

// The cookie, session and rate limit mocks are in jest.route.setup.ts (loaded for every route test).
// Checking the current password, the guess limit and the transaction are the service's job.
jest.mock("@/src/features/profile/server", () => ({
  passwordChangeService: { changeMyPassword: jest.fn() },
}));
const service = jest.mocked(passwordChangeService);

const PATH = "/api/me/password";

const valid = {
  currentPassword: "Old!Passw0rd",
  newPassword: "Str0ng!Passw0rd",
  confirmPassword: "Str0ng!Passw0rd",
};

const change = (data?: unknown) => call(PATCH, "PATCH", PATH, { body: data });

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.organizer);
  service.changeMyPassword.mockResolvedValue({ otherSessionsSignedOut: 2 });
});
afterEach(() => jest.restoreAllMocks());

describe("PATCH /api/me/password", () => {
  it("changes the password and answers how many other sign-ins were ended", async () => {
    const res = await change(valid);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: { otherSessionsSignedOut: 2 } });
  });

  it("hands the service the signed-in user and the session in use, from the login", async () => {
    await change(valid);

    expect(service.changeMyPassword).toHaveBeenCalledTimes(1);
    expect(service.changeMyPassword).toHaveBeenCalledWith(
      { id: users.organizer.id, sessionId: users.organizer.sessionId },
      valid,
    );
  });

  it("ignores a user id or session id in the body: they come from the login only", async () => {
    await change({
      ...valid,
      userId: users.admin.id,
      sessionId: "00000000-0000-4000-8000-000000000000",
    });

    const [actor, data] = service.changeMyPassword.mock.calls[0];
    expect(actor).toEqual({
      id: users.organizer.id,
      sessionId: users.organizer.sessionId,
    });
    expect(data).not.toHaveProperty("userId");
    expect(data).not.toHaveProperty("sessionId");
  });

  it("keeps the answer out of every cache and never echoes a password", async () => {
    const res = await change(valid);

    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Cookie");
    const text = JSON.stringify(await body(res));
    expect(text).not.toContain(valid.currentPassword);
    expect(text).not.toContain(valid.newPassword);
  });

  it.each([
    ["no fields", {}],
    ["no current password", { ...valid, currentPassword: "" }],
    [
      "a weak new password",
      { ...valid, newPassword: "weak", confirmPassword: "weak" },
    ],
    [
      "a confirmation that does not match",
      { ...valid, confirmPassword: "Different!Passw0rd1" },
    ],
    [
      "the same password as the current one",
      {
        ...valid,
        newPassword: valid.currentPassword,
        confirmPassword: valid.currentPassword,
      },
    ],
    [
      "a current password over 256 characters",
      { ...valid, currentPassword: "a".repeat(257) },
    ],
    ["a number as a password", { ...valid, newPassword: 12345678 }],
  ])("answers 400 for %s, without asking the service", async (_name, data) => {
    const res = await change(data);

    expect(res.status).toBe(400);
    expect(service.changeMyPassword).not.toHaveBeenCalled();
  });

  it("answers 400 for a body that is missing", async () => {
    const res = await change(undefined);

    expect(res.status).toBe(400);
    expect(service.changeMyPassword).not.toHaveBeenCalled();
  });

  it("passes on a wrong current password as a 400 with the field error, never a 401", async () => {
    service.changeMyPassword.mockRejectedValue(
      new ValidationError("Your current password is incorrect", {
        fieldErrors: {
          currentPassword: ["Your current password is incorrect"],
        },
      }),
    );

    const res = await change(valid);

    expect(res.status).toBe(400);
    expect(res.status).not.toBe(401);
    const json = await body<{
      error: {
        code: string;
        details?: { fieldErrors?: Record<string, string[]> };
      };
    }>(res);
    expect(json.error.code).toBe("VALIDATION_ERROR");
    expect(json.error.details?.fieldErrors?.currentPassword).toEqual([
      "Your current password is incorrect",
    ]);
  });

  it("passes on the wrong-guess limit as a 429 with Retry-After", async () => {
    service.changeMyPassword.mockRejectedValue(
      new RateLimitError(
        "Too many wrong passwords. Try again in 10 minutes.",
        600,
      ),
    );

    const res = await change(valid);

    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("600");
  });

  it("passes on the service's 404 when the account is gone", async () => {
    service.changeMyPassword.mockRejectedValue(
      new NotFoundError("Account not found"),
    );

    const res = await change(valid);

    expect(res.status).toBe(404);
  });

  it("refuses a guest (401) without asking the service", async () => {
    signInAs(null);

    const res = await change(valid);

    expect(res.status).toBe(401);
    expect(service.changeMyPassword).not.toHaveBeenCalled();
  });

  it("refuses a caller who may only look (PROFILE_VIEW without PROFILE_MANAGE): 403", async () => {
    signInAs(userWith(["PROFILE_VIEW"]));

    const res = await change(valid);

    expect(res.status).toBe(403);
    expect(service.changeMyPassword).not.toHaveBeenCalled();
  });

  it.each([
    ["an attendee", users.user],
    ["a speaker", users.speaker],
    ["an organizer", users.organizer],
    ["an admin", users.admin],
  ])("lets %s change their own password", async (_name, who) => {
    signInAs(who);

    const res = await change(valid);

    expect(res.status).toBe(200);
    expect(service.changeMyPassword).toHaveBeenCalledWith(
      { id: who.id, sessionId: who.sessionId },
      valid,
    );
  });

  it("counts the caller against the write limit", async () => {
    await change(valid);

    expect(assertRateLimit).toHaveBeenCalledWith(
      "user-write",
      users.organizer.id,
    );
  });

  it("answers 429 when the write limit is reached, without checking any password", async () => {
    rateLimited();

    const res = await change(valid);

    expect(res.status).toBe(429);
    expect(service.changeMyPassword).not.toHaveBeenCalled();
  });
});
