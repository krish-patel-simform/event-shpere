import { CloudinaryError } from "../../../../core/cloudinary/errors";
import { reportFailure } from "../../../../core/http/report-failure";
import {
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
} from "../../../../core/http/errors";
import { AVATAR_MAX_BYTES } from "../../constants";
import { createAvatarService, type AvatarServiceDeps } from "../avatar.service";

// The repository and the Cloudinary client are replaced by fakes: no database, no network.
jest.mock("../profile.repository", () => ({}));
jest.mock("../../../../core/cloudinary/cloudinary", () => ({}));
// Reporting a handled failure is its own helper's job: here only what is reported is checked.
jest.mock("../../../../core/http/report-failure", () => ({
  reportFailure: jest.fn(),
}));

const userId = "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10";
const FOLDER = "event-sphere-dev/avatars";
const NEW_ID = "0d3f6a52-6e61-4d3b-8b86-2f4f1b0a9c11";
const NEW_PUBLIC_ID = `${FOLDER}/${NEW_ID}`;
const OLD_PUBLIC_ID = `${FOLDER}/11111111-2222-4333-8444-555555555555`;
const URL = "https://res.cloudinary.com/demo/image/upload/c_fill/new";

/** A body of these chunks, like a request that streams in. */
function bodyOf(...chunks: number[][]) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(new Uint8Array(chunk));
      controller.close();
    },
  });
}

/** What Cloudinary says it stored, unless a test changes a part of it. */
const stored = {
  publicId: NEW_PUBLIC_ID,
  format: "jpg",
  bytes: 1234,
  width: 400,
  height: 300,
};

type UploadInput = {
  body: ReadableStream<Uint8Array>;
  publicId: string;
  allowedFormats: readonly string[];
};

type Setup = {
  configured?: boolean;
  /** What upload does with what it is given. */
  upload?: (input: UploadInput) => Promise<unknown>;
  /** What replaceAvatarPublicId answers; null = no such user. */
  replaced?: { previous: string | null } | null;
  replaceFails?: Error;
  destroyFails?: Error;
};

/** Reads the whole body, as Cloudinary would, so the byte limit sees every chunk. */
async function drain(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  for (;;) {
    const { done } = await reader.read();
    if (done) return;
  }
}

function setup(options: Setup = {}) {
  const calls: string[] = [];
  const upload = jest.fn(
    options.upload ??
      (async (input: UploadInput) => {
        await drain(input.body);
        calls.push("upload");
        return stored;
      }),
  );
  const destroy = jest.fn(async (publicId: string) => {
    calls.push(`destroy:${publicId}`);
    if (options.destroyFails) throw options.destroyFails;
  });
  const replaceAvatarPublicId = jest.fn(
    async (_userId: string, publicId: string | null) => {
      calls.push(`save:${publicId}`);
      if (options.replaceFails) throw options.replaceFails;
      return options.replaced === undefined
        ? { previous: null }
        : options.replaced;
    },
  );
  const deps = {
    profileRepository: { replaceAvatarPublicId },
    images: {
      isConfigured: () => options.configured ?? true,
      upload,
      destroy,
    },
    avatarUrlFor: (publicId: string) =>
      publicId === NEW_PUBLIC_ID ? URL : null,
    folder: FOLDER,
    newId: () => NEW_ID,
  } as unknown as AvatarServiceDeps;
  return {
    service: createAvatarService(deps),
    calls,
    upload,
    destroy,
    replaceAvatarPublicId,
  };
}

beforeEach(() => jest.mocked(reportFailure).mockClear());

describe("avatarService.replaceMyAvatar", () => {
  it("streams the photo to a new random id in the avatar folder, in the allowed formats only", async () => {
    const t = setup();

    await t.service.replaceMyAvatar(userId, { body: bodyOf([1, 2, 3]) });

    expect(t.upload).toHaveBeenCalledTimes(1);
    expect(t.upload).toHaveBeenCalledWith({
      body: expect.any(ReadableStream),
      publicId: NEW_PUBLIC_ID,
      allowedFormats: ["jpg", "png", "webp"],
    });
  });

  it("never puts the user id in the public id (the link would say whose photo it is)", async () => {
    const t = setup();

    await t.service.replaceMyAvatar(userId, { body: bodyOf([1]) });

    expect(t.upload.mock.calls[0][0].publicId).not.toContain(userId);
  });

  it("saves the new id for the signed-in user and answers the URL built from it", async () => {
    const t = setup();

    const result = await t.service.replaceMyAvatar(userId, {
      body: bodyOf([1]),
    });

    expect(t.replaceAvatarPublicId).toHaveBeenCalledWith(userId, NEW_PUBLIC_ID);
    expect(result).toEqual({ avatarUrl: URL });
    // Only the URL leaves: never the public id behind it.
    expect(JSON.stringify(result)).not.toContain(NEW_PUBLIC_ID);
  });

  describe("replacing a photo", () => {
    it("uploads the new one and saves it BEFORE the old one is deleted", async () => {
      const t = setup({ replaced: { previous: OLD_PUBLIC_ID } });

      await t.service.replaceMyAvatar(userId, { body: bodyOf([1]) });

      expect(t.calls).toEqual([
        "upload",
        `save:${NEW_PUBLIC_ID}`,
        `destroy:${OLD_PUBLIC_ID}`,
      ]);
    });

    it("leaves the person with the old photo when the upload fails (only the new id is cleaned up)", async () => {
      const t = setup({
        replaced: { previous: OLD_PUBLIC_ID },
        upload: async () => {
          throw new CloudinaryError("unavailable", "boom");
        },
      });

      await expect(
        t.service.replaceMyAvatar(userId, { body: bodyOf([1]) }),
      ).rejects.toBeInstanceOf(ServiceUnavailableError);
      expect(t.replaceAvatarPublicId).not.toHaveBeenCalled();
      expect(t.destroy).toHaveBeenCalledTimes(1);
      expect(t.destroy).toHaveBeenCalledWith(NEW_PUBLIC_ID);
      expect(t.destroy).not.toHaveBeenCalledWith(OLD_PUBLIC_ID);
    });

    it("answers fine when the old photo cannot be deleted (it is only logged)", async () => {
      const t = setup({
        replaced: { previous: OLD_PUBLIC_ID },
        destroyFails: new CloudinaryError("unavailable", "delete failed"),
      });

      await expect(
        t.service.replaceMyAvatar(userId, { body: bodyOf([1]) }),
      ).resolves.toEqual({ avatarUrl: URL });
      expect(reportFailure).toHaveBeenCalledWith(
        "[profile] profile photo not deleted from Cloudinary:",
        expect.objectContaining({ message: "delete failed" }),
      );
    });

    it("never deletes anything outside the avatar folder, whatever the database says", async () => {
      const t = setup({
        replaced: { previous: "event-sphere/events/cover-image" },
      });

      await t.service.replaceMyAvatar(userId, { body: bodyOf([1]) });

      expect(t.destroy).not.toHaveBeenCalled();
    });

    it("has nothing to delete for a first photo", async () => {
      const t = setup({ replaced: { previous: null } });

      await t.service.replaceMyAvatar(userId, { body: bodyOf([1]) });

      expect(t.destroy).not.toHaveBeenCalled();
    });
  });

  describe("when the photo is refused", () => {
    it("is a 400 'too big' once the stream passes the limit, and nothing is saved or kept", async () => {
      // A real Cloudinary would fail as the body fails: the fake drains and passes the error on.
      const t = setup({
        upload: async ({ body }) => {
          await drain(body);
          return stored;
        },
      });
      const oversized = bodyOf(
        Array.from({ length: AVATAR_MAX_BYTES }, () => 1),
        [2],
      );

      const error = await t.service
        .replaceMyAvatar(userId, { body: oversized })
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ValidationError);
      expect((error as ValidationError).message).toBe(
        "The photo must be 2 MB or smaller",
      );
      expect(t.replaceAvatarPublicId).not.toHaveBeenCalled();
    });

    it("lets a photo of exactly the limit through", async () => {
      const t = setup();
      const exact = bodyOf(Array.from({ length: AVATAR_MAX_BYTES }, () => 1));

      await expect(
        t.service.replaceMyAvatar(userId, { body: exact }),
      ).resolves.toEqual({ avatarUrl: URL });
    });

    it("is a 400 'use a JPEG, PNG or WebP' when Cloudinary rejects the file", async () => {
      const t = setup({
        upload: async () => {
          throw new CloudinaryError("rejected", "Invalid image file");
        },
      });

      const error = await t.service
        .replaceMyAvatar(userId, { body: bodyOf([1]) })
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ValidationError);
      expect((error as ValidationError).message).toBe(
        "Use a JPEG, PNG or WebP image.",
      );
      expect(t.replaceAvatarPublicId).not.toHaveBeenCalled();
    });

    it.each([
      ["a format that is not allowed", { format: "gif" }],
      ["no real width", { width: 0 }],
      ["no real height", { height: 0 }],
      ["more bytes than allowed", { bytes: AVATAR_MAX_BYTES + 1 }],
      ["another public id than the one asked for", { publicId: "x/y" }],
    ])(
      "is a 400 for a file Cloudinary stored with %s, and the stored file is deleted again",
      async (_name, wrong) => {
        const t = setup({
          upload: async ({ body }) => {
            await drain(body);
            return { ...stored, ...wrong };
          },
        });

        await expect(
          t.service.replaceMyAvatar(userId, { body: bodyOf([1]) }),
        ).rejects.toBeInstanceOf(ValidationError);
        expect(t.replaceAvatarPublicId).not.toHaveBeenCalled();

        // What Cloudinary stored is removed again, as long as it is in the avatar folder.
        const keptId = (
          "publicId" in wrong ? wrong.publicId : NEW_PUBLIC_ID
        ) as string;
        if (keptId.startsWith(`${FOLDER}/`)) {
          expect(t.destroy).toHaveBeenCalledWith(keptId);
        } else {
          expect(t.destroy).not.toHaveBeenCalled();
        }
      },
    );
  });

  describe("when Cloudinary cannot be used", () => {
    it("is a 503 AVATAR_UNAVAILABLE when it is not set up, without reading the body", async () => {
      const t = setup({ configured: false });

      const error = await t.service
        .replaceMyAvatar(userId, { body: bodyOf([1]) })
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ServiceUnavailableError);
      expect((error as ServiceUnavailableError).code).toBe(
        "AVATAR_UNAVAILABLE",
      );
      expect(t.upload).not.toHaveBeenCalled();
    });

    it("is a 503 when Cloudinary is down, and logs the reason without any secret", async () => {
      const t = setup({
        upload: async () => {
          throw new CloudinaryError("unavailable", "Cloudinary timed out");
        },
      });

      const error = await t.service
        .replaceMyAvatar(userId, { body: bodyOf([1]) })
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ServiceUnavailableError);
      expect((error as ServiceUnavailableError).code).toBe(
        "AVATAR_UNAVAILABLE",
      );
      expect(reportFailure).toHaveBeenCalledWith(
        "[profile] profile photo upload failed:",
        expect.objectContaining({ message: "Cloudinary timed out" }),
      );
    });

    it("deletes the id it tried to upload when Cloudinary times out (the file may still arrive), and is still a 503 if that delete fails", async () => {
      const t = setup({
        upload: async () => {
          throw new CloudinaryError("unavailable", "Cloudinary timed out");
        },
        destroyFails: new CloudinaryError("unavailable", "delete failed"),
      });

      await expect(
        t.service.replaceMyAvatar(userId, { body: bodyOf([1]) }),
      ).rejects.toBeInstanceOf(ServiceUnavailableError);
      expect(t.destroy).toHaveBeenCalledWith(NEW_PUBLIC_ID);
    });

    it("passes on an error that is not Cloudinary's (the browser went away)", async () => {
      const aborted = new Error("aborted");
      const t = setup({
        upload: async () => {
          throw aborted;
        },
      });

      await expect(
        t.service.replaceMyAvatar(userId, { body: bodyOf([1]) }),
      ).rejects.toBe(aborted);
    });
  });

  describe("when saving the new id fails", () => {
    it("deletes the photo that was just uploaded, so nothing is left behind", async () => {
      const failure = new Error("database is down");
      const t = setup({ replaceFails: failure });

      await expect(
        t.service.replaceMyAvatar(userId, { body: bodyOf([1]) }),
      ).rejects.toBe(failure);

      expect(t.calls).toEqual([
        "upload",
        `save:${NEW_PUBLIC_ID}`,
        `destroy:${NEW_PUBLIC_ID}`,
      ]);
    });

    it("is a 404 and deletes the uploaded photo when the account is gone", async () => {
      const t = setup({ replaced: null });

      await expect(
        t.service.replaceMyAvatar(userId, { body: bodyOf([1]) }),
      ).rejects.toBeInstanceOf(NotFoundError);
      expect(t.destroy).toHaveBeenCalledWith(NEW_PUBLIC_ID);
    });
  });
});

describe("avatarService.removeMyAvatar", () => {
  it("clears the id for the signed-in user, then deletes the image, and answers no photo", async () => {
    const t = setup({ replaced: { previous: OLD_PUBLIC_ID } });

    const result = await t.service.removeMyAvatar(userId);

    expect(result).toEqual({ avatarUrl: null });
    expect(t.calls).toEqual(["save:null", `destroy:${OLD_PUBLIC_ID}`]);
    expect(t.replaceAvatarPublicId).toHaveBeenCalledWith(userId, null);
  });

  it("is fine when there is no photo, and can be sent twice", async () => {
    const t = setup({ replaced: { previous: null } });

    await expect(t.service.removeMyAvatar(userId)).resolves.toEqual({
      avatarUrl: null,
    });
    await expect(t.service.removeMyAvatar(userId)).resolves.toEqual({
      avatarUrl: null,
    });
    expect(t.destroy).not.toHaveBeenCalled();
  });

  it("works even when Cloudinary is not set up (the id is cleared, the delete is only logged)", async () => {
    const t = setup({
      configured: false,
      replaced: { previous: OLD_PUBLIC_ID },
      destroyFails: new CloudinaryError("not_configured", "not configured"),
    });

    await expect(t.service.removeMyAvatar(userId)).resolves.toEqual({
      avatarUrl: null,
    });
    expect(t.replaceAvatarPublicId).toHaveBeenCalledWith(userId, null);
  });

  it("answers fine when the image cannot be deleted from Cloudinary (it is only logged)", async () => {
    const t = setup({
      replaced: { previous: OLD_PUBLIC_ID },
      destroyFails: new CloudinaryError("unavailable", "delete failed"),
    });

    await expect(t.service.removeMyAvatar(userId)).resolves.toEqual({
      avatarUrl: null,
    });
    expect(reportFailure).toHaveBeenCalledWith(
      "[profile] profile photo not deleted from Cloudinary:",
      expect.objectContaining({ message: "delete failed" }),
    );
  });

  it("never deletes anything outside the avatar folder", async () => {
    const t = setup({ replaced: { previous: "somewhere/else/image" } });

    await t.service.removeMyAvatar(userId);

    expect(t.destroy).not.toHaveBeenCalled();
  });

  it("is a 404 when the account is gone", async () => {
    const t = setup({ replaced: null });

    await expect(t.service.removeMyAvatar(userId)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});
