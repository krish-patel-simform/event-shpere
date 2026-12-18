import { readFileSync } from "node:fs";
import { join } from "node:path";
import { notificationTypeSchema } from "../../schemas/notification.schema";
import {
  notificationAction,
  type NotificationLinkSource,
} from "../notification-action";

const none: Omit<NotificationLinkSource, "type"> = {
  eventId: null,
  eventSlug: null,
  paymentId: null,
  refundId: null,
  pollId: null,
};
const EVENT = "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10";
const PAYMENT = "5d6e7f8a-9b0c-4d1e-8f2a-3b4c5d6e7f8a";
const REFUND = "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d";
const POLL = "6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8d9e";

describe("notificationAction", () => {
  it("sends a PAID ticket to its receipt in the payment history (a receipt has the payment's id)", () => {
    expect(
      notificationAction({
        ...none,
        type: "registration_confirmed",
        eventId: EVENT,
        paymentId: PAYMENT,
      }),
    ).toEqual({ label: "View receipt", href: `/payment-history/${PAYMENT}` });
  });

  it("keeps the ticket for a free registration, which has no payment", () => {
    expect(
      notificationAction({
        ...none,
        type: "registration_confirmed",
        eventId: EVENT,
      }),
    ).toEqual({ label: "View ticket", href: `/my-tickets/${EVENT}` });
  });

  it.each(["registration_cancelled", "checked_in"] as const)(
    "sends %s straight to the page of THAT ticket",
    (type) => {
      expect(notificationAction({ ...none, type, eventId: EVENT })).toEqual({
        label: "View ticket",
        href: `/my-tickets/${EVENT}`,
      });
    },
  );

  it.each([
    "registration_confirmed",
    "registration_cancelled",
    "checked_in",
  ] as const)(
    "sends %s to the list of tickets when the event is gone (nothing to open directly)",
    (type) => {
      expect(notificationAction({ ...none, type })).toEqual({
        label: "View ticket",
        href: "/my-tickets",
      });
    },
  );

  it("sends a failed payment to the payment history", () => {
    expect(notificationAction({ ...none, type: "payment_failed" })).toEqual({
      label: "View payments",
      href: "/payment-history",
    });
  });

  it("sends a refund to its receipt, or to the history when the refund is gone", () => {
    expect(
      notificationAction({
        ...none,
        type: "refund_processed",
        refundId: REFUND,
      }),
    ).toEqual({ label: "View receipt", href: `/payment-history/${REFUND}` });
    expect(notificationAction({ ...none, type: "refund_processed" })).toEqual({
      label: "View payments",
      href: "/payment-history",
    });
  });

  it.each(["event_cancelled", "announcement"] as const)(
    "sends %s to the event page, and has no link when the event is gone",
    (type) => {
      expect(
        notificationAction({ ...none, type, eventSlug: "cloud-native-day" }),
      ).toEqual({ label: "View event", href: "/events/cloud-native-day" });
      expect(notificationAction({ ...none, type })).toBeUndefined();
    },
  );

  it.each(["session_updated", "session_cancelled"] as const)(
    "sends %s to the agenda",
    (type) => {
      expect(notificationAction({ ...none, type })).toEqual({
        label: "View agenda",
        href: "/my-agenda",
      });
    },
  );

  it("sends an opened poll to that poll, and has no link when the poll is gone", () => {
    expect(
      notificationAction({ ...none, type: "poll_opened", pollId: POLL }),
    ).toEqual({ label: "Open poll", href: `/live-polls/${POLL}` });
    expect(
      notificationAction({ ...none, type: "poll_opened" }),
    ).toBeUndefined();
  });

  it("has nothing to open for a password change", () => {
    expect(
      notificationAction({ ...none, type: "password_changed" }),
    ).toBeUndefined();
  });

  it("only ever answers an in-app path", () => {
    for (const type of notificationTypeSchema.options) {
      const action = notificationAction({
        type,
        eventId: EVENT,
        eventSlug: "cloud-native-day",
        paymentId: PAYMENT,
        refundId: REFUND,
        pollId: POLL,
      });
      if (action) {
        expect(action.href.startsWith("/")).toBe(true);
        expect(action.href.startsWith("//")).toBe(false);
      }
    }
  });
});

// The push worker runs outside Next (Node with the `react-server` condition), where a React
// component barrel cannot load. Another feature's route helpers must come from its plain
// `routes.ts`, never from its index.ts (which also exports components).
describe("notification-action imports", () => {
  it("take other features' paths from their routes.ts, never from a feature's index (it has components)", () => {
    const source = readFileSync(
      join(__dirname, "..", "notification-action.ts"),
      "utf8",
    );
    const featureImports = [
      ...source.matchAll(/from "(\.\.\/\.\.\/[a-z-]+(?:\/[a-z-]+)?)"/g),
    ].map((match) => match[1]);

    expect(featureImports.length).toBeGreaterThan(0);
    for (const path of featureImports) {
      expect(path).toMatch(/\/routes$/);
    }
  });
});
