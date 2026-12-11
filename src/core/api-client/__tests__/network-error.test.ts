/** @jest-environment jsdom */
import { ApiError } from "../base-api.service";
import {
  isNetworkError,
  isOfflineFailure,
  showsStoredCopy,
} from "../network-error";

const NETWORK = new ApiError(0, "NETWORK_ERROR", "Could not reach the server.");

function setOnline(online: boolean) {
  Object.defineProperty(navigator, "onLine", {
    configurable: true,
    value: online,
  });
}

afterEach(() => Reflect.deleteProperty(navigator, "onLine"));

describe("isNetworkError", () => {
  it("is true when the request got no answer at all", () => {
    expect(isNetworkError(NETWORK)).toBe(true);
  });

  it.each([
    ["a 500", new ApiError(500, "INTERNAL_ERROR", "Boom")],
    ["a 401", new ApiError(401, "UNAUTHENTICATED", "No")],
    ["a 404", new ApiError(404, "NOT_FOUND", "Missing")],
    ["a plain Error", new Error("x")],
    ["a string", "NETWORK_ERROR"],
    ["undefined", undefined],
    ["null", null],
  ])(
    "is false for %s: the server did answer, or it is not an API error",
    (_name, error) => {
      expect(isNetworkError(error)).toBe(false);
    },
  );
});

describe("showsStoredCopy", () => {
  it("is true only for data that could not be refreshed for lack of a connection", () => {
    expect(showsStoredCopy({ data: [1], error: NETWORK })).toBe(true);
  });

  it.each([
    ["a 500", new ApiError(500, "INTERNAL_ERROR", "Boom")],
    ["a 403", new ApiError(403, "FORBIDDEN", "No")],
    ["a 401 (the session ended)", new ApiError(401, "UNAUTHENTICATED", "No")],
    ["a plain Error", new Error("x")],
    ["no error", null],
  ])(
    "is false when the refresh failed with %s: that is shown",
    (_name, error) => {
      expect(showsStoredCopy({ data: [1], error })).toBe(false);
    },
  );

  it("is false when there is nothing stored to show", () => {
    expect(showsStoredCopy({ data: undefined, error: NETWORK })).toBe(false);
  });
});

describe("isOfflineFailure", () => {
  it("is true for a network error while the browser says it is offline", () => {
    setOnline(false);

    expect(isOfflineFailure(NETWORK)).toBe(true);
  });

  it("is false for a network error while the browser says it is online (a server that is down may come back)", () => {
    setOnline(true);

    expect(isOfflineFailure(NETWORK)).toBe(false);
  });

  it("is false for any other error, even while offline", () => {
    setOnline(false);

    expect(isOfflineFailure(new ApiError(500, "INTERNAL_ERROR", "Boom"))).toBe(
      false,
    );
  });
});
