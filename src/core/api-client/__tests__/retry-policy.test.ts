/** @jest-environment jsdom */
import { ApiError } from "../base-api.service";
import { shouldRetryQuery } from "../retry-policy";

const NETWORK = new ApiError(0, "NETWORK_ERROR", "Could not reach the server.");

function setOnline(online: boolean) {
  Object.defineProperty(navigator, "onLine", {
    configurable: true,
    value: online,
  });
}

afterEach(() => Reflect.deleteProperty(navigator, "onLine"));

describe("shouldRetryQuery", () => {
  it("retries a failure that may pass next time, twice at most", () => {
    const serverError = new ApiError(500, "INTERNAL_ERROR", "Boom");

    expect(shouldRetryQuery(0, serverError)).toBe(true);
    expect(shouldRetryQuery(1, serverError)).toBe(true);
    expect(shouldRetryQuery(2, serverError)).toBe(false);
  });

  it.each([
    ["a 400", new ApiError(400, "BAD_REQUEST", "x")],
    ["a 404", new ApiError(404, "NOT_FOUND", "x")],
    ["a 429 (rate limited)", new ApiError(429, "RATE_LIMITED", "x")],
    ["a 503 (the server asked for time)", new ApiError(503, "UNKNOWN", "x")],
  ])("never retries %s", (_name, error) => {
    expect(shouldRetryQuery(0, error)).toBe(false);
  });

  it("retries a network failure while the browser thinks it is online (the server may come back)", () => {
    setOnline(true);

    expect(shouldRetryQuery(0, NETWORK)).toBe(true);
    expect(shouldRetryQuery(2, NETWORK)).toBe(false);
  });

  it("does NOT retry a network failure while the browser knows it is offline: it cannot pass until the connection returns", () => {
    setOnline(false);

    expect(shouldRetryQuery(0, NETWORK)).toBe(false);
  });

  it("still retries a server error, even if the browser says offline: only network failures are skipped", () => {
    setOnline(false);

    expect(
      shouldRetryQuery(0, new ApiError(500, "INTERNAL_ERROR", "Boom")),
    ).toBe(true);
  });
});
