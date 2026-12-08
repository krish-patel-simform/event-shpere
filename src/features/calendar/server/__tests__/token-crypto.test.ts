import { randomBytes } from "node:crypto";

import { env } from "../../../../config/env";
import { decryptToken, encryptToken } from "../token-crypto";

// A fake env: the test changes the key through the import, without a real .env. (Jest moves
// jest.mock above the imports, so the fake is made inside the mock, not in a variable.)
jest.mock("../../../../config/env", () => ({ env: {} }));
const mockEnv = env as { GOOGLE_TOKEN_ENCRYPTION_KEY?: string };

const base64Key = () => randomBytes(32).toString("base64");

describe("token-crypto", () => {
  beforeEach(() => {
    mockEnv.GOOGLE_TOKEN_ENCRYPTION_KEY = base64Key();
  });

  it("gives back the same token it locked", () => {
    expect(decryptToken(encryptToken("1//refresh-token"))).toBe(
      "1//refresh-token",
    );
  });

  it("does not store the token in readable form", () => {
    expect(encryptToken("1//refresh-token")).not.toContain("refresh-token");
  });

  it("locks the same token differently each time (random iv)", () => {
    expect(encryptToken("same")).not.toBe(encryptToken("same"));
  });

  it("accepts a key written as 64 hex characters", () => {
    mockEnv.GOOGLE_TOKEN_ENCRYPTION_KEY = randomBytes(32).toString("hex");
    expect(decryptToken(encryptToken("hex-key"))).toBe("hex-key");
  });

  it("refuses a stored text that was changed", () => {
    const [version, iv, tag, cipher] = encryptToken("secret").split(".");
    // Flip the first character of the cipher.
    const flipped = (cipher[0] === "A" ? "B" : "A") + cipher.slice(1);
    expect(() => decryptToken([version, iv, tag, flipped].join("."))).toThrow();
  });

  it("cannot be unlocked with another key", () => {
    const stored = encryptToken("secret");
    mockEnv.GOOGLE_TOKEN_ENCRYPTION_KEY = base64Key();
    expect(() => decryptToken(stored)).toThrow();
  });

  it("refuses a stored text in an unknown format", () => {
    expect(() => decryptToken("plain-text")).toThrow(/unknown format/);
  });

  it("refuses a key that is not 32 bytes", () => {
    mockEnv.GOOGLE_TOKEN_ENCRYPTION_KEY = "x".repeat(40);
    expect(() => encryptToken("secret")).toThrow(/32 bytes/);
  });

  it("answers 503 GOOGLE_NOT_CONFIGURED when there is no key", () => {
    mockEnv.GOOGLE_TOKEN_ENCRYPTION_KEY = undefined;
    expect(() => encryptToken("secret")).toThrow(
      expect.objectContaining({ code: "GOOGLE_NOT_CONFIGURED", status: 503 }),
    );
  });
});
