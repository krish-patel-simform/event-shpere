import { ApiError } from "@/src/core/api-client/base-api.service";
import { AVATAR_MAX_BYTES } from "../../constants";
import { avatarErrorMessage, checkAvatarFile } from "../avatar-file";

describe("checkAvatarFile", () => {
  it.each(["image/jpeg", "image/png", "image/webp"])(
    "accepts a %s of a normal size",
    (type) => {
      expect(checkAvatarFile({ type, size: 500_000 })).toBeNull();
    },
  );

  it("accepts a file of exactly the limit, and refuses one byte more", () => {
    expect(
      checkAvatarFile({ type: "image/png", size: AVATAR_MAX_BYTES }),
    ).toBeNull();
    expect(
      checkAvatarFile({ type: "image/png", size: AVATAR_MAX_BYTES + 1 }),
    ).toBe("The photo must be 2 MB or smaller.");
  });

  it.each([
    ["image/gif"],
    ["image/svg+xml"],
    ["application/pdf"],
    ["text/plain"],
    [""],
  ])("refuses the type %j", (type) => {
    expect(checkAvatarFile({ type, size: 1000 })).toBe(
      "Use a JPEG, PNG or WebP image.",
    );
  });

  it("refuses an empty file", () => {
    expect(checkAvatarFile({ type: "image/jpeg", size: 0 })).toBe(
      "That file is empty. Choose another photo.",
    );
  });

  it("says the type problem first when a file has both problems", () => {
    expect(
      checkAvatarFile({ type: "application/pdf", size: AVATAR_MAX_BYTES + 1 }),
    ).toBe("Use a JPEG, PNG or WebP image.");
  });
});

describe("avatarErrorMessage", () => {
  it.each([
    [400, "Use a JPEG, PNG or WebP image."],
    [503, "Profile photos are not available right now. Try again later."],
  ])(
    "shows the server's own message for a %i (it is written for people)",
    (status, message) => {
      expect(avatarErrorMessage(new ApiError(status, "X", message))).toBe(
        message,
      );
    },
  );

  it("tells the person to wait after too many changes (429)", () => {
    expect(
      avatarErrorMessage(
        new ApiError(429, "RATE_LIMITED", "Too many requests"),
      ),
    ).toBe("Too many photo changes. Wait a minute and try again.");
  });

  it("shows the 'could not reach the server' message when there was no answer", () => {
    expect(
      avatarErrorMessage(
        new ApiError(0, "NETWORK_ERROR", "Could not reach the server."),
      ),
    ).toBe("Could not reach the server.");
  });

  it.each([
    ["a 500", new ApiError(500, "SERVER", "stack trace here")],
    ["a 404", new ApiError(404, "NOT_FOUND", "Profile not found")],
    ["something that is not an ApiError", new Error("boom")],
    ["a thrown string", "boom"],
  ])("gives a general message, never the detail, for %s", (_name, error) => {
    const message = avatarErrorMessage(error);

    expect(message).toBe(
      "We couldn't update your photo. Try again in a moment.",
    );
  });
});
