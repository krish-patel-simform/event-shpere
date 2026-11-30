import { cardBrandName, formatCardExpiry, isCardExpired } from "../saved-card";

describe("cardBrandName", () => {
  it("names the known brands", () => {
    expect(cardBrandName("visa")).toBe("Visa");
    expect(cardBrandName("amex")).toBe("American Express");
  });

  it("capitalises an unknown brand instead of hiding it", () => {
    expect(cardBrandName("some_new_brand")).toBe("Some New Brand");
  });
});

describe("formatCardExpiry", () => {
  it("pads the month", () => {
    expect(formatCardExpiry(3, 2030)).toBe("03 / 2030");
    expect(formatCardExpiry(12, 2030)).toBe("12 / 2030");
  });
});

describe("isCardExpired", () => {
  const at = new Date(2026, 10, 25); // 25 November 2026

  it("is good through the last day of its expiry month", () => {
    expect(isCardExpired(11, 2026, at)).toBe(false);
  });

  it("is expired the month after", () => {
    expect(isCardExpired(10, 2026, at)).toBe(true);
    expect(isCardExpired(12, 2025, at)).toBe(true);
  });

  it("is valid in a later month or year", () => {
    expect(isCardExpired(12, 2026, at)).toBe(false);
    expect(isCardExpired(1, 2027, at)).toBe(false);
  });
});
