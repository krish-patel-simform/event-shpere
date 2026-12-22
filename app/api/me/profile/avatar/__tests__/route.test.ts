import { NotFoundError, ServiceUnavailableError } from "@/src/core/http";
import { assertRateLimit } from "@/src/core/http/rate-limit";
import { AVATAR_MAX_BYTES } from "@/src/features/profile";
import { avatarService } from "@/src/features/profile/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  userWith,
  users,
} from "../../../../__fixtures__/route-test";
import { DELETE, POST } from "../route";

// The cookie, session and rate limit mocks are in jest.route.setup.ts (loaded for every route test).
// Streaming to Cloudinary, the byte limit and the saving are the service's job.
jest.mock("@/src/features/profile/server", () => ({
  avatarService: { replaceMyAvatar: jest.fn(), removeMyAvatar: jest.fn() },
}));
const service = jest.mocked(avatarService);

const PATH = "/api/me/profile/avatar";
const URL = "https://res.cloudinary.com/demo/image/upload/c_fill/photo";

const photo = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

const upload = (
  headers: Record<string, string> = { "content-type": "image/jpeg" },
  rawBody: Uint8Array<ArrayBuffer> = photo,
) => call(POST, "POST", PATH, { rawBody, headers });

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.user);
  service.replaceMyAvatar.mockResolvedValue({ avatarUrl: URL });
  service.removeMyAvatar.mockResolvedValue({ avatarUrl: null });
});
afterEach(() => jest.restoreAllMocks());

describe("POST /api/me/profile/avatar", () => {
  it("hands the photo's stream to the service for the signed-in user, and answers where it is now", async () => {
    const res = await upload();

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: { avatarUrl: URL } });
    expect(service.replaceMyAvatar).toHaveBeenCalledTimes(1);
    expect(service.replaceMyAvatar).toHaveBeenCalledWith(users.user.id, {
      // A stream, never the bytes read into memory first.
      body: expect.any(ReadableStream),
    });
  });

  it("streams the request body through unchanged", async () => {
    await upload();

    const { body: stream } = service.replaceMyAvatar.mock.calls[0][1];
    const received: number[] = [];
    const reader = stream.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received.push(...value);
    }
    expect(received).toEqual([...photo]);
  });

  it("keeps the answer out of every cache", async () => {
    const res = await upload();

    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Cookie");
  });

  it.each(["image/jpeg", "image/png", "image/webp"])(
    "accepts %s",
    async (type) => {
      const res = await upload({ "content-type": type });

      expect(res.status).toBe(200);
    },
  );

  it("reads the type whatever its case or parameters", async () => {
    const res = await upload({ "content-type": "Image/JPEG; charset=binary" });

    expect(res.status).toBe(200);
  });

  it.each([
    ["a GIF", "image/gif"],
    ["an SVG (it can carry script)", "image/svg+xml"],
    ["a PDF", "application/pdf"],
    ["JSON", "application/json"],
    ["a multipart form", "multipart/form-data; boundary=x"],
    ["plain text", "text/plain"],
  ])("refuses %s (400) before the service is asked", async (_name, type) => {
    const res = await upload({ "content-type": type });

    expect(res.status).toBe(400);
    expect(service.replaceMyAvatar).not.toHaveBeenCalled();
  });

  it("refuses a request with no content type (400)", async () => {
    const res = await call(POST, "POST", PATH, { rawBody: photo });

    expect(res.status).toBe(400);
    expect(service.replaceMyAvatar).not.toHaveBeenCalled();
  });

  it("refuses a request with no body (400)", async () => {
    const res = await call(POST, "POST", PATH, {
      headers: { "content-type": "image/png" },
    });

    expect(res.status).toBe(400);
    expect(service.replaceMyAvatar).not.toHaveBeenCalled();
  });

  it("refuses a body that declares itself too big (400) before a byte is read", async () => {
    const res = await upload({
      "content-type": "image/jpeg",
      "content-length": String(AVATAR_MAX_BYTES + 1),
    });

    expect(res.status).toBe(400);
    expect(service.replaceMyAvatar).not.toHaveBeenCalled();
  });

  it("passes on 'photos not available' as a 503 with its code", async () => {
    service.replaceMyAvatar.mockRejectedValue(
      new ServiceUnavailableError("AVATAR_UNAVAILABLE", "Not available"),
    );

    const res = await upload();

    expect(res.status).toBe(503);
    expect((await body<{ error: { code: string } }>(res)).error.code).toBe(
      "AVATAR_UNAVAILABLE",
    );
  });

  it("passes on the service's 404 when the account is gone", async () => {
    service.replaceMyAvatar.mockRejectedValue(new NotFoundError("Not found"));

    const res = await upload();

    expect(res.status).toBe(404);
  });

  it("refuses a guest (401) without reading the body", async () => {
    signInAs(null);

    const res = await upload();

    expect(res.status).toBe(401);
    expect(service.replaceMyAvatar).not.toHaveBeenCalled();
  });

  it.each([
    ["only look (PROFILE_VIEW)", ["PROFILE_VIEW"]],
    [
      "change their name and password (PROFILE_MANAGE) but have no personal details",
      ["PROFILE_VIEW", "PROFILE_MANAGE"],
    ],
  ])("refuses a caller who may %s: 403", async (_name, permissions) => {
    signInAs(userWith(permissions));

    const res = await upload();

    expect(res.status).toBe(403);
    expect(service.replaceMyAvatar).not.toHaveBeenCalled();
  });

  it("lets an attendee change their own photo", async () => {
    signInAs(users.user);

    const res = await upload();

    expect(res.status).toBe(200);
    expect(service.replaceMyAvatar).toHaveBeenCalledWith(users.user.id, {
      body: expect.any(ReadableStream),
    });
  });

  it.each([
    ["a speaker (their photo is part of the speaker profile)", users.speaker],
    ["an organizer", users.organizer],
    ["an admin", users.admin],
  ])(
    "refuses %s with a 403 before reading the body: they have no account photo",
    async (_name, who) => {
      signInAs(who);

      const res = await upload();

      expect(res.status).toBe(403);
      expect(service.replaceMyAvatar).not.toHaveBeenCalled();
    },
  );

  it("counts the caller against the upload limit", async () => {
    await upload();

    expect(assertRateLimit).toHaveBeenCalledWith("user-upload", users.user.id);
  });

  it("answers 429 when the upload limit is reached, without reading the body", async () => {
    rateLimited();

    const res = await upload();

    expect(res.status).toBe(429);
    expect(service.replaceMyAvatar).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/me/profile/avatar", () => {
  const remove = () => call(DELETE, "DELETE", PATH);

  it("takes the signed-in user's photo away and answers no photo", async () => {
    const res = await remove();

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: { avatarUrl: null } });
    expect(service.removeMyAvatar).toHaveBeenCalledWith(users.user.id);
  });

  it("keeps the answer out of every cache", async () => {
    const res = await remove();

    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("refuses a guest (401)", async () => {
    signInAs(null);

    const res = await remove();

    expect(res.status).toBe(401);
    expect(service.removeMyAvatar).not.toHaveBeenCalled();
  });

  it.each([
    ["PROFILE_VIEW", ["PROFILE_VIEW"]],
    ["PROFILE_VIEW and PROFILE_MANAGE", ["PROFILE_VIEW", "PROFILE_MANAGE"]],
  ])(
    "refuses a caller with only %s, no personal details (403)",
    async (_name, permissions) => {
      signInAs(userWith(permissions));

      const res = await remove();

      expect(res.status).toBe(403);
      expect(service.removeMyAvatar).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["a speaker", users.speaker],
    ["an organizer", users.organizer],
    ["an admin", users.admin],
  ])("refuses %s (403): they have no account photo", async (_name, who) => {
    signInAs(who);

    const res = await remove();

    expect(res.status).toBe(403);
    expect(service.removeMyAvatar).not.toHaveBeenCalled();
  });

  it("passes on the service's 404 when the account is gone", async () => {
    service.removeMyAvatar.mockRejectedValue(new NotFoundError("Not found"));

    const res = await remove();

    expect(res.status).toBe(404);
  });

  it("counts the caller against the write limit", async () => {
    await remove();

    expect(assertRateLimit).toHaveBeenCalledWith("user-write", users.user.id);
  });
});
