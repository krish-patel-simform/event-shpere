import { emailTypeLabel, isLinkExpired } from "../email-failure-display";

describe("emailTypeLabel", () => {
  it.each([
    ["account-setup", "Account setup"],
    ["cms-access", "Content access"],
    ["organizer-rejected", "Application rejected"],
    ["notification-email", "Notification"],
  ])("calls %s '%s'", (type, label) => {
    expect(emailTypeLabel(type)).toBe(label);
  });

  it("shows an unknown type as it is", () => {
    expect(emailTypeLabel("newsletter")).toBe("newsletter");
  });
});

describe("isLinkExpired", () => {
  const now = new Date("2026-12-15T12:00:00.000Z");

  it("is true once the deadline has passed", () => {
    expect(isLinkExpired("2026-12-14T12:00:00.000Z", now)).toBe(true);
  });

  it("is true at the exact deadline", () => {
    expect(isLinkExpired("2026-12-15T12:00:00.000Z", now)).toBe(true);
  });

  it("is false while the link still works", () => {
    expect(isLinkExpired("2026-12-16T12:00:00.000Z", now)).toBe(false);
  });

  it("is false when there is no known deadline", () => {
    expect(isLinkExpired(null, now)).toBe(false);
  });
});
