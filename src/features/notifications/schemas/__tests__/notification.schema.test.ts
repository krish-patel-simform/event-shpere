import {
  notificationIdParam,
  notificationListQuery,
  notificationSchema,
  notificationTypeSchema,
} from "../notification.schema";

describe("notificationListQuery", () => {
  it("defaults to the first page of ten, all notifications", () => {
    expect(notificationListQuery.parse({})).toEqual({
      filter: "all",
      page: 1,
      pageSize: 10,
    });
  });

  it("reads page numbers from the query text", () => {
    expect(
      notificationListQuery.parse({ page: "2", pageSize: "25" }),
    ).toMatchObject({ page: 2, pageSize: 25 });
  });

  it.each(["all", "unread", "announcement", "poll_opened"])(
    "accepts the filter %s",
    (filter) => {
      expect(notificationListQuery.safeParse({ filter }).success).toBe(true);
    },
  );

  it.each([
    { filter: "sessions" },
    { filter: "ALL" },
    { filter: "" },
    { page: "0" },
    { page: "-1" },
    { page: "1.5" },
    { pageSize: "7" },
    { pageSize: "1000" },
  ])("refuses %j", (query) => {
    expect(notificationListQuery.safeParse(query).success).toBe(false);
  });

  it("has one filter per type of the enum, and no separate categories", () => {
    for (const type of notificationTypeSchema.options) {
      expect(notificationListQuery.safeParse({ filter: type }).success).toBe(
        true,
      );
    }
  });
});

describe("notificationIdParam", () => {
  it("accepts a uuid and refuses anything else", () => {
    expect(
      notificationIdParam.safeParse({
        id: "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01",
      }).success,
    ).toBe(true);
    expect(notificationIdParam.safeParse({ id: "abc" }).success).toBe(false);
    expect(notificationIdParam.safeParse({ id: "1; DROP" }).success).toBe(
      false,
    );
  });
});

describe("notificationSchema", () => {
  const valid = {
    id: "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01",
    type: "checked_in",
    title: "Checked in.",
    body: "",
    createdAt: "2026-12-17T09:00:00.000Z",
    readAt: null,
    isUrgent: false,
  };

  it("accepts a notification with and without a link", () => {
    expect(notificationSchema.safeParse(valid).success).toBe(true);
    expect(
      notificationSchema.safeParse({
        ...valid,
        action: { label: "View ticket", href: "/my-tickets" },
      }).success,
    ).toBe(true);
  });

  it("refuses a link that is not an in-app path", () => {
    expect(
      notificationSchema.safeParse({
        ...valid,
        action: { label: "Go", href: "https://evil.example" },
      }).success,
    ).toBe(false);
  });

  it("refuses an unknown type and a blank title", () => {
    expect(
      notificationSchema.safeParse({ ...valid, type: "weekly_summary" })
        .success,
    ).toBe(false);
    expect(notificationSchema.safeParse({ ...valid, title: "" }).success).toBe(
      false,
    );
  });
});
