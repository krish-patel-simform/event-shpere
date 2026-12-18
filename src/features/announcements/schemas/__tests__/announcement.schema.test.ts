import {
  ANNOUNCEMENT_MESSAGE_MAX,
  ANNOUNCEMENT_TITLE_MAX,
} from "../../constants";
import {
  announcementEventParam,
  sendAnnouncementBody,
  sendAnnouncementResultSchema,
} from "../announcement.schema";

describe("sendAnnouncementBody", () => {
  it("accepts a title alone and fills the defaults", () => {
    expect(sendAnnouncementBody.parse({ title: "Doors open early" })).toEqual({
      title: "Doors open early",
      message: "",
      isUrgent: false,
    });
  });

  it("trims the title and the message", () => {
    expect(
      sendAnnouncementBody.parse({ title: "  Hello  ", message: "  Bye \n" }),
    ).toMatchObject({ title: "Hello", message: "Bye" });
  });

  it.each([
    ["no title", {}],
    ["a blank title", { title: "   " }],
    [
      "a title that is too long",
      { title: "x".repeat(ANNOUNCEMENT_TITLE_MAX + 1) },
    ],
    [
      "a message that is too long",
      { title: "Hi", message: "x".repeat(ANNOUNCEMENT_MESSAGE_MAX + 1) },
    ],
    ["urgent that is not a boolean", { title: "Hi", isUrgent: "yes" }],
  ])("refuses %s", (_, body) => {
    expect(sendAnnouncementBody.safeParse(body).success).toBe(false);
  });

  it("accepts the longest title and message", () => {
    expect(
      sendAnnouncementBody.safeParse({
        title: "x".repeat(ANNOUNCEMENT_TITLE_MAX),
        message: "y".repeat(ANNOUNCEMENT_MESSAGE_MAX),
      }).success,
    ).toBe(true);
  });

  it("does not let the request choose the audience or the type", () => {
    const parsed = sendAnnouncementBody.parse({
      title: "Hi",
      userIds: ["someone"],
      type: "password_changed",
      eventId: "x",
    });

    expect(Object.keys(parsed).sort()).toEqual([
      "isUrgent",
      "message",
      "title",
    ]);
  });
});

describe("announcementEventParam", () => {
  it("accepts an event id and refuses anything else before it reaches Postgres", () => {
    expect(
      announcementEventParam.safeParse({
        eventId: "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10",
      }).success,
    ).toBe(true);
    expect(announcementEventParam.safeParse({ eventId: "nope" }).success).toBe(
      false,
    );
  });
});

describe("sendAnnouncementResultSchema", () => {
  it("is a count of people, never negative", () => {
    expect(sendAnnouncementResultSchema.parse({ recipients: 0 })).toEqual({
      recipients: 0,
    });
    expect(
      sendAnnouncementResultSchema.safeParse({ recipients: -1 }).success,
    ).toBe(false);
  });
});
