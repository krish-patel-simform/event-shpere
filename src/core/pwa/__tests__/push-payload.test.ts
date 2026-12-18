import {
  clickTargetPath,
  FALLBACK_PUSH_PATH,
  GENERIC_PUSH_PAYLOAD,
  parsePushPayload,
  pushNotificationOptions,
  safeTargetPath,
} from "../push-payload";

const ORIGIN = "https://eventsphere.example";

const valid = {
  notificationId: "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01",
  title: "You're registered for Cloud Native Day.",
  body: "Your ticket is ready.",
  url: "/my-tickets/cloud-native-day",
};

describe("parsePushPayload", () => {
  it("accepts a message the server sends", () => {
    expect(parsePushPayload(valid)).toEqual(valid);
  });

  it("keeps only the four fields and drops anything else", () => {
    const parsed = parsePushPayload({ ...valid, endpoint: "x", extra: 1 });

    expect(parsed).toEqual(valid);
  });

  it("fills an empty body and the notification center when those are missing", () => {
    expect(parsePushPayload({ notificationId: "n1", title: "Hello" })).toEqual({
      notificationId: "n1",
      title: "Hello",
      body: "",
      url: FALLBACK_PUSH_PATH,
    });
  });

  it.each([
    ["null", null],
    ["a string", "text"],
    ["a number", 5],
    ["an array", []],
    ["an empty object", {}],
    ["no notification id", { title: "Hello" }],
    ["an empty notification id", { notificationId: "", title: "Hello" }],
    ["no title", { notificationId: "n1" }],
    ["a blank title", { notificationId: "n1", title: "   " }],
    ["a title that is not text", { notificationId: "n1", title: 4 }],
    [
      "a body that is not text",
      { notificationId: "n1", title: "Hello", body: {} },
    ],
    [
      "a url that is not text",
      { notificationId: "n1", title: "Hello", url: ["/a"] },
    ],
  ])("refuses %s", (_name, raw) => {
    expect(parsePushPayload(raw)).toBeNull();
  });
});

describe("safeTargetPath", () => {
  it.each([
    "/my-tickets/cloud-native-day",
    "/notifications",
    "/payment-history/7c2e4d31",
    "/events?tab=sessions#top",
    "/",
  ])("lets the in-app path %s through unchanged", (path) => {
    expect(safeTargetPath(path, ORIGIN)).toBe(path);
  });

  it.each([
    ["another site", "https://evil.example/phish"],
    ["a protocol-relative address", "//evil.example/phish"],
    ["a backslash address", "/\\evil.example"],
    ["a tab hidden in the slashes", "/\t/evil.example"],
    ["a line break hidden in the slashes", "/\n/evil.example"],
    ["a javascript: link", "javascript:alert(1)"],
    ["a data: link", "data:text/html,hi"],
    ["a relative path", "my-tickets"],
    ["an empty string", ""],
    ["an API route", "/api/auth/logout"],
    ["the API root", "/api"],
    ["a number", 5],
    ["nothing", undefined],
    ["null", null],
  ])("sends %s to the notification center instead", (_name, raw) => {
    expect(safeTargetPath(raw, ORIGIN)).toBe(FALLBACK_PUSH_PATH);
  });

  it("does not treat a page that merely starts with 'api' as an API route", () => {
    expect(safeTargetPath("/apiary", ORIGIN)).toBe("/apiary");
  });
});

describe("pushNotificationOptions", () => {
  it("builds the title and the options from the message", () => {
    expect(pushNotificationOptions(valid, ORIGIN)).toEqual({
      title: valid.title,
      options: {
        body: valid.body,
        tag: valid.notificationId,
        icon: "/icons/icon-192.png",
        data: { url: "/my-tickets/cloud-native-day" },
      },
    });
  });

  it("checks the link here too: an off-site link is stored as the notification center", () => {
    const { options } = pushNotificationOptions(
      { ...valid, url: "https://evil.example/phish" },
      ORIGIN,
    );

    expect(options.data.url).toBe(FALLBACK_PUSH_PATH);
  });

  it("makes something readable of the generic message", () => {
    const { title, options } = pushNotificationOptions(
      GENERIC_PUSH_PAYLOAD,
      ORIGIN,
    );

    expect(title).toBe("EventSphere");
    expect(options.body).not.toBe("");
    expect(options.data.url).toBe(FALLBACK_PUSH_PATH);
  });
});

describe("clickTargetPath", () => {
  it("reads the link stored with the notification", () => {
    expect(clickTargetPath({ url: "/my-tickets/x" }, ORIGIN)).toBe(
      "/my-tickets/x",
    );
  });

  it.each([
    ["no data", undefined],
    ["null data", null],
    ["data that is not an object", "text"],
    ["data without a url", {}],
    ["an off-site url", { url: "https://evil.example" }],
  ])("falls back to the notification center for %s", (_name, data) => {
    expect(clickTargetPath(data, ORIGIN)).toBe(FALLBACK_PUSH_PATH);
  });
});
