import { assertCronRequest } from "../cron-auth";

jest.mock("server-only", () => ({}));
// `mock...` names may be used inside a jest.mock factory. A getter, so each test sets the secret.
const mockEnv: { CRON_SECRET: string | undefined } = { CRON_SECRET: undefined };
jest.mock("../../../config/env", () => ({
  get env() {
    return mockEnv;
  },
}));

const SECRET = "a-long-random-cron-secret-123";

const request = (authorization?: string) =>
  new Request("http://localhost/api/cron/anything", {
    headers: authorization === undefined ? {} : { authorization },
  });

beforeEach(() => {
  mockEnv.CRON_SECRET = SECRET;
});

describe("assertCronRequest", () => {
  it("lets in the call that carries the right bearer secret", () => {
    expect(() => assertCronRequest(request(`Bearer ${SECRET}`))).not.toThrow();
  });

  it("answers 401 without an Authorization header", () => {
    expect(() => assertCronRequest(request())).toThrow(
      expect.objectContaining({ status: 401 }),
    );
  });

  it.each([
    ["a wrong secret", "Bearer not-the-secret-at-all-000"],
    ["the secret without the Bearer word", SECRET],
    ["another scheme", `Basic ${SECRET}`],
    ["the right secret with something added", `Bearer ${SECRET}x`],
    ["a shorter header", "Bearer a"],
    ["an empty header", ""],
  ])("answers 401 for %s", (_name, header) => {
    expect(() => assertCronRequest(request(header))).toThrow(
      expect.objectContaining({ status: 401 }),
    );
  });

  it("does not crash on a header of another length: the comparison is length-safe", () => {
    // timingSafeEqual throws on buffers of different length unless both are hashed first.
    expect(() => assertCronRequest(request("x".repeat(5000)))).toThrow(
      expect.objectContaining({ status: 401 }),
    );
  });

  describe("when no secret is configured", () => {
    it("answers 503, never letting anybody in", () => {
      mockEnv.CRON_SECRET = undefined;

      expect(() => assertCronRequest(request(`Bearer ${SECRET}`))).toThrow(
        expect.objectContaining({ status: 503, code: "CRON_NOT_CONFIGURED" }),
      );
    });

    it("does not treat 'Bearer undefined' or an empty header as the secret", () => {
      mockEnv.CRON_SECRET = undefined;

      expect(() => assertCronRequest(request("Bearer undefined"))).toThrow(
        expect.objectContaining({ status: 503 }),
      );
      expect(() => assertCronRequest(request(""))).toThrow(
        expect.objectContaining({ status: 503 }),
      );
    });
  });
});
