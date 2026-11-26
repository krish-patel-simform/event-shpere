/** @jest-environment jsdom */
import {
  buildStripeAppearance,
  PAYMENT_ELEMENT_OPTIONS,
} from "../stripe-appearance";

describe("PAYMENT_ELEMENT_OPTIONS", () => {
  it("turns off Link and the wallets, so only the card form is left", () => {
    expect(PAYMENT_ELEMENT_OPTIONS.wallets).toEqual({
      link: "never",
      applePay: "never",
      googlePay: "never",
    });
  });

  it("hides Stripe's own consent line: the panel shows EventSphere's", () => {
    expect(PAYMENT_ELEMENT_OPTIONS.terms).toEqual({ card: "never" });
  });
});

describe("buildStripeAppearance", () => {
  afterEach(() => jest.restoreAllMocks());

  it("uses the colours our tokens have right now, so it follows the theme", () => {
    const colors: Record<string, string> = {
      "var(--surface)": "rgb(19, 27, 39)",
      "var(--foreground)": "rgb(242, 246, 251)",
      "var(--muted)": "rgb(179, 191, 207)",
      "var(--field)": "rgb(113, 131, 157)",
      "var(--brand)": "rgb(47, 115, 196)",
      "var(--danger)": "rgb(255, 154, 145)",
    };
    jest
      .spyOn(window, "getComputedStyle")
      .mockImplementation(
        (element) =>
          ({
            color: colors[(element as HTMLElement).style.color] ?? "",
          }) as CSSStyleDeclaration,
      );

    const appearance = buildStripeAppearance();

    expect(appearance.theme).toBe("flat");
    expect(appearance.variables).toMatchObject({
      colorBackground: "rgb(19, 27, 39)",
      colorText: "rgb(242, 246, 251)",
      colorPrimary: "rgb(47, 115, 196)",
      colorDanger: "rgb(255, 154, 145)",
    });
    expect(appearance.rules?.[".Input"]).toMatchObject({
      border: "1px solid rgb(113, 131, 157)",
    });
  });

  it("leaves the colours out, instead of sending empty ones, when the browser cannot resolve them", () => {
    jest
      .spyOn(window, "getComputedStyle")
      .mockReturnValue({ color: "" } as CSSStyleDeclaration);

    const appearance = buildStripeAppearance();

    expect(appearance.variables).not.toHaveProperty("colorBackground");
    expect(appearance.variables).not.toHaveProperty("colorPrimary");
    expect(appearance.variables).toHaveProperty("borderRadius", "4px");
  });

  it("removes its probe element from the page", () => {
    buildStripeAppearance();

    expect(document.body.children).toHaveLength(0);
  });
});
