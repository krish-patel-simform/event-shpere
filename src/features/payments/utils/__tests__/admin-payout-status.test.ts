import type { AdminPayoutAccountDto } from "../../schemas/stripe-payout-account.schema";
import {
  ADMIN_STATE_LABEL,
  adminPayoutStateOf,
  adminTabOf,
  countByTab,
  reasonAndEffect,
} from "../admin-payout-status";

const base: AdminPayoutAccountDto = {
  organizerId: "00000000-0000-4000-8000-0000000000aa",
  stripeAccountId: "acct_1Q•••8Hx2",
  detailsSubmitted: true,
  transfersEnabled: true,
  payoutsEnabled: true,
  disabledReason: null,
  disconnectedAt: null,
  organizationName: "Acme Events",
  ownerName: "Ada Lovelace",
  email: "owner@acme.test",
};
const account = (
  over: Partial<AdminPayoutAccountDto>,
): AdminPayoutAccountDto => ({ ...base, ...over });

const notStarted = account({
  stripeAccountId: null,
  detailsSubmitted: false,
  transfersEnabled: false,
  payoutsEnabled: false,
});
const notReady = account({
  detailsSubmitted: false,
  transfersEnabled: false,
  payoutsEnabled: false,
});
const verifying = account({ transfersEnabled: false, payoutsEnabled: false });
const restricted = account({
  transfersEnabled: false,
  payoutsEnabled: false,
  disabledReason: "requirements_past_due",
});
const paused = account({ disconnectedAt: "2026-03-01T00:00:00.000Z" });

describe("adminPayoutStateOf", () => {
  it.each([
    ["not_started", notStarted],
    ["not_ready", notReady],
    ["verifying", verifying],
    ["restricted", restricted],
    ["active", base],
    ["closed", paused],
  ] as const)("is %s", (state, row) => {
    expect(adminPayoutStateOf(row)).toBe(state);
  });

  it("never shows a disconnected account as active, even with every flag on", () => {
    expect(adminPayoutStateOf(paused)).not.toBe("active");
  });
});

describe("adminTabOf", () => {
  it.each([
    ["active", "active"],
    ["restricted", "restricted"],
    ["closed", "closed"],
    ["not_ready", "setting_up"],
    ["verifying", "setting_up"],
    ["not_started", "setting_up"],
  ] as const)("puts %s under the %s tab", (state, tab) => {
    expect(adminTabOf(state)).toBe(tab);
  });
});

describe("countByTab", () => {
  it("counts every group, with 0 for an empty one", () => {
    expect(countByTab([])).toEqual({
      active: 0,
      restricted: 0,
      setting_up: 0,
      closed: 0,
    });
  });

  it("groups the three 'still getting there' states together", () => {
    expect(
      countByTab([base, restricted, notStarted, notReady, verifying, paused]),
    ).toEqual({ active: 1, restricted: 1, setting_up: 3, closed: 1 });
  });
});

describe("reasonAndEffect", () => {
  it("says an active account can take payments", () => {
    expect(reasonAndEffect(base, "active")).toEqual({
      reason: "—",
      effect: "Can take payments",
    });
  });

  it("explains a restriction in words, never the raw Stripe code", () => {
    const { reason, effect } = reasonAndEffect(restricted, "restricted");

    expect(reason).toMatch(/missing information/);
    expect(reason).not.toContain("requirements_past_due");
    expect(effect).toBe("New payments blocked");
  });

  it("falls back to a generic reason when Stripe gave none", () => {
    expect(
      reasonAndEffect(account({ disabledReason: null }), "restricted").reason,
    ).toBe("Stripe has restricted this account.");
  });

  it.each([
    ["not_ready", "Cannot publish paid events"],
    ["not_started", "Free events only"],
    ["verifying", "Payments start when Stripe is done"],
    ["closed", "Payments paused"],
  ] as const)("says what %s means for the events", (state, effect) => {
    expect(reasonAndEffect(base, state).effect).toBe(effect);
  });
});

describe("ADMIN_STATE_LABEL", () => {
  it("has a label for every state", () => {
    expect(ADMIN_STATE_LABEL.closed).toBe("Disconnected");
    expect(Object.values(ADMIN_STATE_LABEL).every(Boolean)).toBe(true);
  });
});
