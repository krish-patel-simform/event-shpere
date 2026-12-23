import { Writable } from "node:stream";

// The SDK and the env are replaced, so no test touches the network. resetModules() before each
// load gives every test a fresh module (the client configures the SDK only once per module).
jest.mock("cloudinary", () => ({
  v2: {
    config: jest.fn(),
    url: jest.fn(),
    uploader: { upload_stream: jest.fn(), destroy: jest.fn() },
  },
}));
jest.mock("../../../config/env", () => ({ env: {} }));

type UploadCallback = (
  error?: { message: string; http_code: number },
  result?: Record<string, unknown>,
) => void;

const FULL = {
  CLOUDINARY_CLOUD_NAME: "demo",
  CLOUDINARY_API_KEY: "key-123",
  CLOUDINARY_API_SECRET: "secret-456",
};

const PUBLIC_ID =
  "event-sphere-dev/avatars/0d3f6a52-6e61-4d3b-8b86-2f4f1b0a9c11";

const STORED = {
  public_id: PUBLIC_ID,
  format: "jpg",
  bytes: 5,
  width: 400,
  height: 300,
  secure_url: "https://res.cloudinary.com/demo/image/upload/x",
};

async function load(settings: Record<string, string | undefined> = FULL) {
  jest.resetModules();
  // The mocked env is a plain object: write the settings of this test into it.
  const { env } = (await import("../../../config/env")) as unknown as {
    env: Record<string, string | undefined>;
  };
  Object.assign(env, settings);
  const { v2 } = await import("cloudinary");
  const loaded = await import("../cloudinary");
  return {
    ...loaded,
    sdk: v2 as unknown as {
      config: jest.Mock;
      url: jest.Mock;
      uploader: { upload_stream: jest.Mock; destroy: jest.Mock };
    },
  };
}

/** A web stream that yields these chunks and then ends (or fails, when `fail` is given). */
function bodyOf(chunks: number[][], fail?: Error) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(new Uint8Array(chunk));
      if (fail) controller.error(fail);
      else controller.close();
    },
  });
}

/**
 * A stand-in for the SDK's upload stream: it collects every chunk it is given and, when the body
 * ends, answers with `outcome` through the SDK's callback.
 */
function fakeSink(
  sdk: { uploader: { upload_stream: jest.Mock } },
  outcome: (callback: UploadCallback) => void,
) {
  const received: Buffer[] = [];
  sdk.uploader.upload_stream.mockImplementation(
    (_options: unknown, callback: UploadCallback) =>
      new Writable({
        write(chunk: Buffer, _encoding, done) {
          received.push(chunk);
          done();
        },
        final(done) {
          outcome(callback);
          done();
        },
      }),
  );
  return received;
}

afterEach(() => jest.useRealTimers());

describe("cloudinaryClient: settings", () => {
  it("is configured only when all three settings are set", async () => {
    expect((await load()).cloudinaryClient.isConfigured()).toBe(true);
    for (const missing of Object.keys(FULL)) {
      const partial = { ...FULL, [missing]: undefined };
      expect((await load(partial)).cloudinaryClient.isConfigured()).toBe(false);
    }
  });

  it("refuses to upload or delete without them, and touches the SDK not at all", async () => {
    const { cloudinaryClient, sdk } = await load({});

    await expect(
      cloudinaryClient.upload({
        body: bodyOf([[1]]),
        publicId: PUBLIC_ID,
        allowedFormats: ["jpg"],
      }),
    ).rejects.toMatchObject({ kind: "not_configured" });
    await expect(cloudinaryClient.destroy(PUBLIC_ID)).rejects.toMatchObject({
      kind: "not_configured",
    });
    expect(sdk.uploader.upload_stream).not.toHaveBeenCalled();
    expect(sdk.uploader.destroy).not.toHaveBeenCalled();
    expect(sdk.config).not.toHaveBeenCalled();
  });

  it("gives the SDK its settings once, over https", async () => {
    const { cloudinaryClient, sdk } = await load();
    sdk.uploader.destroy.mockResolvedValue({ result: "ok" });

    await cloudinaryClient.destroy(PUBLIC_ID);
    await cloudinaryClient.destroy(PUBLIC_ID);

    expect(sdk.config).toHaveBeenCalledTimes(1);
    expect(sdk.config).toHaveBeenCalledWith({
      cloud_name: "demo",
      api_key: "key-123",
      api_secret: "secret-456",
      secure: true,
    });
  });
});

describe("cloudinaryClient.upload", () => {
  it("passes the chunks on one by one as they arrive, never as one big buffer", async () => {
    const { cloudinaryClient, sdk } = await load();
    const received = fakeSink(sdk, (callback) => callback(undefined, STORED));

    await cloudinaryClient.upload({
      body: bodyOf([[1, 2], [3], [4, 5]]),
      publicId: PUBLIC_ID,
      allowedFormats: ["jpg"],
    });

    expect(received.map((chunk) => [...chunk])).toEqual([[1, 2], [3], [4, 5]]);
  });

  it("asks Cloudinary for a new image under that public id, in the allowed formats only", async () => {
    const { cloudinaryClient, sdk } = await load();
    fakeSink(sdk, (callback) => callback(undefined, STORED));

    await cloudinaryClient.upload({
      body: bodyOf([[1]]),
      publicId: PUBLIC_ID,
      allowedFormats: ["jpg", "png", "webp"],
    });

    expect(sdk.uploader.upload_stream).toHaveBeenCalledWith(
      {
        public_id: PUBLIC_ID,
        resource_type: "image",
        overwrite: false,
        allowed_formats: ["jpg", "png", "webp"],
      },
      expect.any(Function),
    );
  });

  it("answers what Cloudinary stored, and nothing else of its answer", async () => {
    const { cloudinaryClient, sdk } = await load();
    fakeSink(sdk, (callback) => callback(undefined, STORED));

    const stored = await cloudinaryClient.upload({
      body: bodyOf([[1]]),
      publicId: PUBLIC_ID,
      allowedFormats: ["jpg"],
    });

    expect(stored).toEqual({
      publicId: PUBLIC_ID,
      format: "jpg",
      bytes: 5,
      width: 400,
      height: 300,
    });
  });

  it("calls a 400 'rejected' (the file is not acceptable)", async () => {
    const { cloudinaryClient, sdk } = await load();
    fakeSink(sdk, (callback) =>
      callback({ message: "Invalid image file", http_code: 400 }),
    );

    await expect(
      cloudinaryClient.upload({
        body: bodyOf([[1]]),
        publicId: PUBLIC_ID,
        allowedFormats: ["jpg"],
      }),
    ).rejects.toMatchObject({
      name: "CloudinaryError",
      kind: "rejected",
      message: "Invalid image file",
    });
  });

  it.each([401, 420, 500, 503])(
    "calls an HTTP %i 'unavailable' (not the person's doing)",
    async (httpCode) => {
      const { cloudinaryClient, sdk } = await load();
      fakeSink(sdk, (callback) =>
        callback({ message: "nope", http_code: httpCode }),
      );

      await expect(
        cloudinaryClient.upload({
          body: bodyOf([[1]]),
          publicId: PUBLIC_ID,
          allowedFormats: ["jpg"],
        }),
      ).rejects.toMatchObject({ kind: "unavailable" });
    },
  );

  it("gives back the body's own error unchanged (e.g. the byte limit), not a Cloudinary one", async () => {
    const { cloudinaryClient, sdk } = await load();
    fakeSink(sdk, (callback) => callback(undefined, STORED));
    const tooBig = new Error("Upload is larger than 2097152 bytes");

    await expect(
      cloudinaryClient.upload({
        body: bodyOf([[1, 2]], tooBig),
        publicId: PUBLIC_ID,
        allowedFormats: ["jpg"],
      }),
    ).rejects.toBe(tooBig);
  });

  it("gives up with 'unavailable' when Cloudinary does not answer in time", async () => {
    jest.useFakeTimers();
    const { cloudinaryClient, sdk, CLOUDINARY_TIMEOUT_MS } = await load();
    // The body never ends and Cloudinary never answers.
    fakeSink(sdk, () => undefined);
    const neverEnds = new ReadableStream<Uint8Array>({ start() {} });

    const outcome = cloudinaryClient
      .upload({
        body: neverEnds,
        publicId: PUBLIC_ID,
        allowedFormats: ["jpg"],
      })
      .catch((error: unknown) => error);
    await jest.advanceTimersByTimeAsync(CLOUDINARY_TIMEOUT_MS);

    expect(await outcome).toMatchObject({
      kind: "unavailable",
      message: "Cloudinary timed out",
    });
  });

  it.each([
    ["a path that climbs out", "event-sphere/../secrets"],
    ["a query string", "avatars/x?a=b"],
    ["a space", "avatars/my photo"],
    ["a leading slash", "/avatars/x"],
    ["an empty id", ""],
  ])(
    "refuses %s as a public id, before anything is sent",
    async (_name, id) => {
      const { cloudinaryClient, sdk } = await load();

      await expect(
        cloudinaryClient.upload({
          body: bodyOf([[1]]),
          publicId: id,
          allowedFormats: ["jpg"],
        }),
      ).rejects.toMatchObject({ kind: "rejected" });
      expect(sdk.uploader.upload_stream).not.toHaveBeenCalled();
    },
  );
});

describe("cloudinaryClient.destroy", () => {
  it("deletes the image and clears it from the CDN", async () => {
    const { cloudinaryClient, sdk } = await load();
    sdk.uploader.destroy.mockResolvedValue({ result: "ok" });

    await cloudinaryClient.destroy(PUBLIC_ID);

    expect(sdk.uploader.destroy).toHaveBeenCalledWith(PUBLIC_ID, {
      resource_type: "image",
      invalidate: true,
    });
  });

  it("treats an image that is already gone as done, so a repeated delete is safe", async () => {
    const { cloudinaryClient, sdk } = await load();
    sdk.uploader.destroy.mockResolvedValue({ result: "not found" });

    await expect(cloudinaryClient.destroy(PUBLIC_ID)).resolves.toBeUndefined();
  });

  it("is 'unavailable' for any other answer, or when the call fails", async () => {
    const { cloudinaryClient, sdk } = await load();

    sdk.uploader.destroy.mockResolvedValueOnce({ result: "error" });
    await expect(cloudinaryClient.destroy(PUBLIC_ID)).rejects.toMatchObject({
      kind: "unavailable",
    });

    sdk.uploader.destroy.mockRejectedValueOnce(new Error("socket hang up"));
    await expect(cloudinaryClient.destroy(PUBLIC_ID)).rejects.toMatchObject({
      kind: "unavailable",
      message: "socket hang up",
    });
  });

  it("refuses a public id that is not made of safe characters, without calling Cloudinary", async () => {
    const { cloudinaryClient, sdk } = await load();

    await expect(
      cloudinaryClient.destroy("avatars/../../other"),
    ).rejects.toMatchObject({ kind: "rejected" });
    expect(sdk.uploader.destroy).not.toHaveBeenCalled();
  });
});

describe("cloudinaryClient.imageUrl", () => {
  it("builds the https URL with the transformation, from the cloud name only", async () => {
    const { cloudinaryClient, sdk } = await load();
    sdk.url.mockReturnValue("https://res.cloudinary.com/demo/image/upload/x");
    const transformation = { width: 256, height: 256, crop: "fill" };

    const url = cloudinaryClient.imageUrl(PUBLIC_ID, transformation);

    expect(url).toBe("https://res.cloudinary.com/demo/image/upload/x");
    expect(sdk.url).toHaveBeenCalledWith(PUBLIC_ID, {
      cloud_name: "demo",
      secure: true,
      transformation,
    });
  });

  it("never puts a secret in a URL", async () => {
    const { cloudinaryClient, sdk } = await load();
    sdk.url.mockReturnValue("https://res.cloudinary.com/demo/image/upload/x");

    cloudinaryClient.imageUrl(PUBLIC_ID, { width: 64 });

    expect(JSON.stringify(sdk.url.mock.calls)).not.toContain("secret-456");
    expect(JSON.stringify(sdk.url.mock.calls)).not.toContain("key-123");
  });

  it("is null when Cloudinary is not configured, or the id is not a safe one", async () => {
    const unconfigured = await load({});
    expect(unconfigured.cloudinaryClient.imageUrl(PUBLIC_ID, {})).toBeNull();

    const configured = await load();
    expect(configured.cloudinaryClient.imageUrl("a/../b", {})).toBeNull();
    expect(configured.sdk.url).not.toHaveBeenCalled();
  });
});
