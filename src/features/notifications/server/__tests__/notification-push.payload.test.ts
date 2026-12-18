import { FALLBACK_PUSH_PATH } from "../../../../core/pwa/push-payload";
import type { NotificationDto } from "../../schemas/notification.schema";
import { buildPushPayload } from "../notification-push.payload";

// The most a push message may carry (PUSH_MAX_PAYLOAD_BYTES in the gateway, which is not loaded here).
const MAX_BYTES = 3_800;

const dto: NotificationDto = {
  id: "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01",
  type: "registration_confirmed",
  title: "You're registered for Cloud Native Day.",
  body: "Your ticket is ready.",
  createdAt: "2026-12-18T09:00:00.000Z",
  readAt: null,
  isUrgent: false,
  action: { label: "View ticket", href: "/my-tickets/cloud-native-day" },
};

const bytes = (payload: unknown) =>
  Buffer.byteLength(JSON.stringify(payload), "utf8");

describe("buildPushPayload", () => {
  it("builds the message the service worker reads: id, title, text and link", () => {
    expect(buildPushPayload(dto)).toEqual({
      notificationId: dto.id,
      title: dto.title,
      body: dto.body,
      url: "/my-tickets/cloud-native-day",
    });
  });

  it("sends the person to the notification center when the notification has no link", () => {
    expect(buildPushPayload({ ...dto, action: undefined }).url).toBe(
      FALLBACK_PUSH_PATH,
    );
  });

  it("keeps an empty text empty", () => {
    expect(buildPushPayload({ ...dto, body: "" }).body).toBe("");
  });

  it("holds only what the worker shows: no type, no read state, no other field", () => {
    expect(Object.keys(buildPushPayload(dto)).sort()).toEqual([
      "body",
      "notificationId",
      "title",
      "url",
    ]);
  });

  it("cuts a long title to 120 characters, ending in an ellipsis", () => {
    const { title } = buildPushPayload({ ...dto, title: "T".repeat(500) });

    expect(Array.from(title)).toHaveLength(120);
    expect(title.endsWith("…")).toBe(true);
  });

  it("cuts a long text to 300 characters, ending in an ellipsis", () => {
    const { body } = buildPushPayload({ ...dto, body: "b".repeat(2_000) });

    expect(Array.from(body)).toHaveLength(300);
    expect(body.endsWith("…")).toBe(true);
  });

  it("leaves a text that fits exactly as it is", () => {
    const body = "b".repeat(300);

    expect(buildPushPayload({ ...dto, body }).body).toBe(body);
  });

  it("never splits a character in half (an emoji takes two UTF-16 units)", () => {
    const { body } = buildPushPayload({ ...dto, body: "🎉".repeat(400) });

    // Every character left is a whole emoji (or the ellipsis).
    expect(Array.from(body.slice(0, -1)).every((c) => c === "🎉")).toBe(true);
    expect(body.endsWith("…")).toBe(true);
  });

  it.each([
    ["4-byte emoji", "🎉"],
    // A control character is written as "\u0001" in JSON: 6 bytes, the worst case there is.
    ["control characters (6 bytes each in JSON)", "\u0001"],
    ["quotes (2 bytes each in JSON)", '"'],
  ])(
    "keeps the whole message under the size a push may carry, even for %s",
    (_name, character) => {
      const payload = buildPushPayload({
        ...dto,
        title: character.repeat(1_000),
        body: character.repeat(1_000),
      });

      expect(bytes(payload)).toBeLessThanOrEqual(MAX_BYTES);
      expect(payload.title).not.toBe("");
      expect(payload.url).toBe("/my-tickets/cloud-native-day");
    },
  );
});
