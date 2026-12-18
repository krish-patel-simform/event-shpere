import {
  getNotificationDeadLettersQuerySchema,
  notificationDeadLetterParamSchema,
  notificationDeadLetterSchema,
} from "../notification-dead-letter.schema";

const ID = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01";

describe("getNotificationDeadLettersQuerySchema", () => {
  it("defaults to page 1, 10 rows, both channels", () => {
    expect(getNotificationDeadLettersQuerySchema.parse({})).toEqual({
      page: 1,
      pageSize: 10,
    });
  });

  it("reads a channel and numbers from the query string", () => {
    expect(
      getNotificationDeadLettersQuerySchema.parse({
        channel: "push",
        page: "3",
        pageSize: "25",
      }),
    ).toEqual({ channel: "push", page: 3, pageSize: 25 });
  });

  it.each([
    ["email has its own screen", { channel: "email" }],
    ["page 0", { page: "0" }],
    ["a page deeper than 100", { page: "101" }],
    ["a page size over 50", { pageSize: "51" }],
  ])("refuses %s", (_, query) => {
    expect(getNotificationDeadLettersQuerySchema.safeParse(query).success).toBe(
      false,
    );
  });
});

describe("notificationDeadLetterParamSchema", () => {
  it("accepts a channel and a notification id", () => {
    expect(
      notificationDeadLetterParamSchema.parse({
        channel: "in_app",
        notificationId: ID,
      }),
    ).toEqual({ channel: "in_app", notificationId: ID });
  });

  it.each([
    ["an unknown channel", { channel: "sms", notificationId: ID }],
    [
      "a job id instead of a notification id",
      { channel: "push", notificationId: `push-${ID}` },
    ],
    ["an id with a colon", { channel: "push", notificationId: "a:b" }],
  ])("refuses %s before anything reaches Redis", (_, params) => {
    expect(notificationDeadLetterParamSchema.safeParse(params).success).toBe(
      false,
    );
  });
});

describe("notificationDeadLetterSchema", () => {
  const dto = {
    channel: "push",
    notificationId: ID,
    type: null,
    errorCode: "PUSH_REJECTED",
    attempts: 1,
    failedAt: "2026-12-18T10:00:00.000Z",
    expiresAt: "2026-12-25T10:00:00.000Z",
  };

  it("accepts a dead letter whose notification was deleted (type null)", () => {
    expect(notificationDeadLetterSchema.safeParse(dto).success).toBe(true);
  });

  it("refuses an error code that is not on the closed list", () => {
    expect(
      notificationDeadLetterSchema.safeParse({
        ...dto,
        errorCode: "boom: x@y.z",
      }).success,
    ).toBe(false);
  });

  it("strips a field that is not in the contract (no title, no endpoint)", () => {
    const parsed = notificationDeadLetterSchema.parse({
      ...dto,
      title: "secret",
      endpoint: "https://push.example/x",
    });

    expect(parsed).not.toHaveProperty("title");
    expect(parsed).not.toHaveProperty("endpoint");
  });
});
