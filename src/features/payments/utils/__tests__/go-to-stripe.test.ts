import { goToStripe, openStripeTab } from "../go-to-stripe";

function fakeTab() {
  return {
    opener: "this page",
    closed: false,
    close: jest.fn(),
    location: { href: "about:blank" },
  };
}

describe("openStripeTab", () => {
  it("cuts the opener so the Stripe page cannot reach back to this one", () => {
    const tab = fakeTab();

    openStripeTab(() => tab);

    expect(tab.opener).toBeNull();
  });

  it("returns null when the browser blocks the tab", () => {
    expect(openStripeTab(() => null)).toBeNull();
  });

  it("points the tab at an https URL", () => {
    const tab = fakeTab();

    const shown = openStripeTab(() => tab)!.show(
      "https://connect.stripe.com/express/abc",
    );

    expect(shown).toBe(true);
    expect(tab.location.href).toBe("https://connect.stripe.com/express/abc");
    expect(tab.close).not.toHaveBeenCalled();
  });

  it.each(["http://stripe.test", "javascript:alert(1)", "not a url"])(
    "refuses %p, closes the tab and does not navigate it",
    (url) => {
      const tab = fakeTab();

      expect(openStripeTab(() => tab)!.show(url)).toBe(false);
      expect(tab.close).toHaveBeenCalledTimes(1);
      expect(tab.location.href).toBe("about:blank");
    },
  );

  it("closes the tab on request, once, and not if it is already closed", () => {
    const tab = fakeTab();
    const stripeTab = openStripeTab(() => tab)!;

    stripeTab.close();
    expect(tab.close).toHaveBeenCalledTimes(1);

    tab.closed = true;
    stripeTab.close();
    expect(tab.close).toHaveBeenCalledTimes(1);
  });
});

describe("goToStripe", () => {
  it("follows an https URL", () => {
    const navigate = jest.fn();

    expect(goToStripe("https://connect.stripe.com/setup/abc", navigate)).toBe(
      true,
    );
    expect(navigate).toHaveBeenCalledWith(
      "https://connect.stripe.com/setup/abc",
    );
  });

  it.each([
    "http://connect.stripe.com/setup/abc",
    "javascript:alert(1)",
    "data:text/html,hi",
    "/organizer/payout",
    "not a url",
    "",
  ])("refuses %p and goes nowhere", (url) => {
    const navigate = jest.fn();

    expect(goToStripe(url, navigate)).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });
});
