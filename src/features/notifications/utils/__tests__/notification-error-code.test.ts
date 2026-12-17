import { z } from "zod";
import { deadLetterErrorCodes } from "../../schemas/notification-job.schema";
import { errorCodeOf } from "../notification-error-code";

function withCode(code: string, message = "boom") {
  return Object.assign(new Error(message), { code });
}

describe("errorCodeOf", () => {
  it.each(["ECONNREFUSED", "ECONNRESET", "ENOTFOUND", "EPIPE"])(
    "maps the network error %s to REDIS_UNAVAILABLE",
    (code) => {
      expect(errorCodeOf(withCode(code))).toBe("REDIS_UNAVAILABLE");
    },
  );

  it.each(["ETIMEDOUT", "ESOCKETTIMEDOUT"])("maps %s to TIMEOUT", (code) => {
    expect(errorCodeOf(withCode(code))).toBe("TIMEOUT");
  });

  it("maps ioredis' own failures to REDIS_UNAVAILABLE", () => {
    expect(errorCodeOf(new Error("Connection is closed."))).toBe(
      "REDIS_UNAVAILABLE",
    );
    const retries = new Error("Reached the max retries per request limit");
    retries.name = "MaxRetriesPerRequestError";
    expect(errorCodeOf(retries)).toBe("REDIS_UNAVAILABLE");
  });

  it("maps a job whose data is not valid to INVALID_JOB", () => {
    const result = z.object({ notificationId: z.uuid() }).safeParse({});
    expect(result.success).toBe(false);
    if (!result.success) expect(errorCodeOf(result.error)).toBe("INVALID_JOB");
  });

  it("maps anything else to UNKNOWN, including a thrown string", () => {
    expect(errorCodeOf(new Error("something odd"))).toBe("UNKNOWN");
    expect(errorCodeOf("a string")).toBe("UNKNOWN");
    expect(errorCodeOf(undefined)).toBe("UNKNOWN");
  });

  it("only ever answers a code of the closed list, and never the raw message", () => {
    const secret = "connect ECONNREFUSED to user@example.com";
    const code = errorCodeOf(new Error(secret));
    expect(deadLetterErrorCodes).toContain(code);
    expect(code).not.toContain("example.com");
  });
});
