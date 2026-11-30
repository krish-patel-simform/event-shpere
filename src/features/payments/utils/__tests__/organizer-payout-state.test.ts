import type { PayoutAccountDto } from "../../schemas/stripe-payout-account.schema";
import {
  canDisconnect,
  canReplace,
  ORGANIZER_PAYOUT_CONTENT,
  organizerPayoutStateOf,
  payoutReasonText,
} from "../organizer-payout-state";

const base: PayoutAccountDto = {
  organizerId: "00000000-0000-4000-8000-0000000000aa",
  stripeAccountId: "acct_1Q•••8Hx2",
  detailsSubmitted: true,
  transfersEnabled: true,
  payoutsEnabled: true,
  disabledReason: null,
  disconnectedAt: null,
};
const account = (over: Partial<PayoutAccountDto>): PayoutAccountDto => ({
  ...base,
  ...over,
});

describe("organizerPayoutStateOf", () => {
  it("is not started with no account at all", () => {
    expect(organizerPayoutStateOf(null)).toBe("not_started");
  });

  it("is not started when the row has no Stripe account id", () => {
    expect(organizerPayoutStateOf(account({ stripeAccountId: null }))).toBe(
      "not_started",
    );
  });

  it("is closed whatever the flags say, so a closed account never looks active", () => {
    expect(
      organizerPayoutStateOf(
        account({ disconnectedAt: "2026-11-20T10:00:00.000Z" }),
      ),
    ).toBe("closed");
  });

  it("is not ready while the details are not submitted", () => {
    expect(
      organizerPayoutStateOf(
        account({
          detailsSubmitted: false,
          transfersEnabled: false,
          payoutsEnabled: false,
        }),
      ),
    ).toBe("not_ready");
  });

  it("is active when transfers and payouts are both on", () => {
    expect(organizerPayoutStateOf(base)).toBe("active");
  });

  it("is verifying when submitted, not working yet, and Stripe gave no reason", () => {
    expect(
      organizerPayoutStateOf(
        account({ transfersEnabled: false, payoutsEnabled: false }),
      ),
    ).toBe("verifying");
  });

  it.each(["requirements_pending_verification", "determining_status"])(
    "is verifying when Stripe's reason is the waiting code %s",
    (code) => {
      expect(
        organizerPayoutStateOf(
          account({ transfersEnabled: false, disabledReason: code }),
        ),
      ).toBe("verifying");
    },
  );

  it("is restricted when Stripe wants something (a code that is not 'wait')", () => {
    expect(
      organizerPayoutStateOf(
        account({
          transfersEnabled: false,
          payoutsEnabled: false,
          disabledReason: "requirements_past_due",
        }),
      ),
    ).toBe("restricted");
  });

  it("is verifying when transfers work but payouts are not on yet and there is no reason", () => {
    expect(organizerPayoutStateOf(account({ payoutsEnabled: false }))).toBe(
      "verifying",
    );
  });
});

describe("ORGANIZER_PAYOUT_CONTENT", () => {
  it("has a headline and a body for every state", () => {
    for (const content of Object.values(ORGANIZER_PAYOUT_CONTENT)) {
      expect(content.headline.length).toBeGreaterThan(0);
      expect(content.body.length).toBeGreaterThan(0);
    }
  });

  it("lets a disconnected organizer connect again", () => {
    expect(ORGANIZER_PAYOUT_CONTENT.closed.primary?.action).toBe("connect");
    expect(ORGANIZER_PAYOUT_CONTENT.closed.secondary).toBeNull();
  });

  it("sends an active organizer to their dashboard and a restricted one to Stripe", () => {
    expect(ORGANIZER_PAYOUT_CONTENT.active.primary?.action).toBe("dashboard");
    expect(ORGANIZER_PAYOUT_CONTENT.restricted.primary?.action).toBe("fix");
    expect(ORGANIZER_PAYOUT_CONTENT.not_started.primary?.action).toBe(
      "connect",
    );
  });
});

describe("canDisconnect", () => {
  it.each(["not_ready", "verifying", "restricted", "active"] as const)(
    "is allowed while an account is connected (%s)",
    (state) => {
      expect(canDisconnect(state)).toBe(true);
    },
  );

  it.each(["not_started", "closed"] as const)(
    "is not offered when there is nothing to disconnect (%s)",
    (state) => {
      expect(canDisconnect(state)).toBe(false);
    },
  );
});

describe("canReplace", () => {
  it.each([
    "not_ready",
    "verifying",
    "restricted",
    "active",
    "closed",
  ] as const)("is allowed when an account exists (%s)", (state) => {
    expect(canReplace(state)).toBe(true);
  });

  it("is not offered before an account exists", () => {
    expect(canReplace("not_started")).toBe(false);
  });
});

describe("payoutReasonText", () => {
  it("is null with no code", () => {
    expect(payoutReasonText(null)).toBeNull();
  });

  it("explains a past-due requirement", () => {
    expect(payoutReasonText("requirements_past_due")).toMatch(
      /missing information/,
    );
  });

  it.each(["rejected_fraud", "rejected_other", "rejected_terms_of_service"])(
    "explains %s as a refusal, never showing the raw code",
    (code) => {
      const text = payoutReasonText(code);
      expect(text).toMatch(/could not approve/);
      expect(text).not.toContain("rejected_");
    },
  );

  it("explains an unsupported business or country", () => {
    expect(payoutReasonText("unsupported_country")).toMatch(/cannot support/);
  });

  it("gives a generic sentence for a code it does not know, never the raw code", () => {
    const text = payoutReasonText("some_future_code");
    expect(text).toMatch(/restricted this account/);
    expect(text).not.toContain("some_future_code");
  });
});
