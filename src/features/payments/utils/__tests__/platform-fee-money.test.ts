import { dollarsToCents, formatMoney } from "../platform-fee-money";

describe("dollarsToCents", () => {
  it.each([
    ["60", 6000],
    ["60.5", 6050],
    ["60.50", 6050],
    ["0", 0],
    ["0.05", 5],
    ["49.99", 4999],
    ["  50  ", 5000],
    ["1000", 100000],
  ])("turns %j into %d cents, exactly", (text, cents) => {
    expect(dollarsToCents(text)).toBe(cents);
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
    expect(dollarsToCents(text)).toBeNull();
  });
});

describe("formatMoney", () => {
  it("drops .00 and keeps real cents", () => {
    expect(formatMoney(5000)).toBe("$50");
    expect(formatMoney(5050)).toBe("$50.50");
    expect(formatMoney(5)).toBe("$0.05");
    expect(formatMoney(0)).toBe("$0");
  });

  it("groups thousands the US way", () => {
    expect(formatMoney(150000)).toBe("$1,500");
    expect(formatMoney(10_000_000)).toBe("$100,000");
  });

  it("can always show two decimals, for a table", () => {
    expect(formatMoney(6000, { fixed: true })).toBe("$60.00");
    expect(formatMoney(0, { fixed: true })).toBe("$0.00");
  });
});
