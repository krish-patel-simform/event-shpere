import { notificationEmailJobSchema } from "../email-jobs.schemas";

const ID = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01";

describe("notificationEmailJobSchema", () => {
  it("accepts the notification id", () => {
    expect(notificationEmailJobSchema.parse({ notificationId: ID })).toEqual({
      notificationId: ID,
    });
  });

  it.each([
    ["an address", { notificationId: ID, to: "olga@acme.test" }],
    ["a title", { notificationId: ID, title: "Doors open early" }],
    ["no id", {}],
    ["an id that is not a uuid", { notificationId: "nope" }],
  ])("refuses a job with %s: it carries the id and nothing else", (_, data) => {
    expect(notificationEmailJobSchema.safeParse(data).success).toBe(false);
  });
});
