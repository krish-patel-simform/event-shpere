import { formatRupees, rupeesToPaise } from "../platform-fee-money";

describe("rupeesToPaise", () => {
  it.each([
    ["60", 6000],
    ["60.5", 6050],
    ["60.50", 6050],
    ["0", 0],
    ["0.05", 5],
    ["49.99", 4999],
    ["  50  ", 5000],
    ["1000", 100000],
  ])("turns %j into %d paise, exactly", (text, paise) => {
    expect(rupeesToPaise(text)).toBe(paise);
  });

  it.each([
    ["an empty text", ""],
    ["a negative amount", "-20"],
    ["three decimals", "49.999"],
    ["text", "fifty"],
    ["a trailing dot", "50."],
    ["a comma amount", "1,500"],
    ["an exponent", "1e3"],
  ])("answers null for %s", (_label, text) => {
    expect(rupeesToPaise(text)).toBeNull();
  });
});

describe("formatRupees", () => {
  it("drops .00 and keeps real paise", () => {
    expect(formatRupees(5000)).toBe("₹50");
    expect(formatRupees(5050)).toBe("₹50.50");
    expect(formatRupees(5)).toBe("₹0.05");
    expect(formatRupees(0)).toBe("₹0");
  });

  it("groups thousands the Indian way", () => {
    expect(formatRupees(150000)).toBe("₹1,500");
    expect(formatRupees(10_000_000)).toBe("₹1,00,000");
  });

  it("can always show two decimals, for a table", () => {
    expect(formatRupees(6000, { fixed: true })).toBe("₹60.00");
    expect(formatRupees(0, { fixed: true })).toBe("₹0.00");
  });
});
