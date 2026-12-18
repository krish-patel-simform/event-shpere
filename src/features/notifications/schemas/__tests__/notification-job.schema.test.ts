import {
  deadLetterEnvelopeSchema,
  notificationJobSchema,
} from "../notification-job.schema";

const ID = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01";

describe("notificationJobSchema", () => {
  it("accepts exactly a notification id", () => {
    expect(notificationJobSchema.parse({ notificationId: ID })).toEqual({
      notificationId: ID,
    });
  });

  it("refuses anything that is not a uuid", () => {
    expect(
      notificationJobSchema.safeParse({ notificationId: "abc" }).success,
    ).toBe(false);
    expect(notificationJobSchema.safeParse({}).success).toBe(false);
  });

  it("refuses extra fields: content must never travel in a job", () => {
    for (const extra of ["title", "body", "email", "endpoint"]) {
      expect(
        notificationJobSchema.safeParse({ notificationId: ID, [extra]: "x" })
          .success,
      ).toBe(false);
    }
  });
});

describe("deadLetterEnvelopeSchema", () => {
  const valid = {
    notificationId: ID,
    channel: "in_app",
    errorCode: "REDIS_UNAVAILABLE",
    attempts: 3,
    originalJobId: `in-app-${ID}`,
    failedAt: 1_765_000_000_000,
  };

  it("accepts a dead letter of any channel", () => {
    for (const channel of ["in_app", "push", "email"]) {
      expect(
        deadLetterEnvelopeSchema.safeParse({ ...valid, channel }).success,
      ).toBe(true);
    }
  });

  it.each([
    "PUSH_RATE_LIMITED",
    "PUSH_PROVIDER_UNAVAILABLE",
    "PUSH_REJECTED",
    "PUSH_NOT_CONFIGURED",
  ])("accepts the push error code %s", (errorCode) => {
    expect(
      deadLetterEnvelopeSchema.safeParse({
        ...valid,
        channel: "push",
        errorCode,
      }).success,
    ).toBe(true);
  });

  it("refuses a channel or an error code outside the closed lists", () => {
    expect(
      deadLetterEnvelopeSchema.safeParse({ ...valid, channel: "sms" }).success,
    ).toBe(false);
    expect(
      deadLetterEnvelopeSchema.safeParse({
        ...valid,
        errorCode: "connect ECONNREFUSED 10.0.0.5:6379",
      }).success,
    ).toBe(false);
  });

  it("refuses zero attempts", () => {
    expect(
      deadLetterEnvelopeSchema.safeParse({ ...valid, attempts: 0 }).success,
    ).toBe(false);
  });
});
