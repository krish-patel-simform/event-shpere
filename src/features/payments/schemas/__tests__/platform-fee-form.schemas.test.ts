import {
  emptyFeeForm,
  feeFormSchema,
  istLocalToIso,
  toCreatePlatformFeeBody,
} from "../platform-fee-form.schemas";

const issues = (values: Partial<typeof emptyFeeForm>) => {
  const result = feeFormSchema.safeParse({ ...emptyFeeForm, ...values });
  return result.success
    ? {}
    : Object.fromEntries(
        result.error.issues.map((issue) => [issue.path[0], issue.message]),
      );
};

describe("feeFormSchema: the amount", () => {
  it("accepts dollars with up to 2 decimals and 0", () => {
    expect(issues({ amount: "60" })).toEqual({});
    expect(issues({ amount: "49.5" })).toEqual({});
    expect(issues({ amount: "0" })).toEqual({});
    expect(issues({ amount: "1000" })).toEqual({});
  });

  it.each([
    ["", "Enter the fee in dollars"],
    ["-20", "The fee cannot be negative"],
    ["49.999", "Use at most 2 decimals (cents)"],
    ["fifty", "Enter a number, like 50 or 49.50"],
    ["1000.01", "The fee cannot be above $1,000"],
    ["5000", "The fee cannot be above $1,000"],
  ])("refuses %j with a message for the person", (amount, message) => {
    expect(issues({ amount }).amount).toBe(message);
  });
});

describe("feeFormSchema: when it starts", () => {
  it("needs no date for 'right away', whatever the date box holds", () => {
    expect(issues({ amount: "60", when: "now", effectiveAt: "" })).toEqual({});
    expect(
      issues({ amount: "60", when: "now", effectiveAt: "garbage" }),
    ).toEqual({});
  });

  it("needs a date for 'on a date'", () => {
    expect(
      issues({ amount: "60", when: "later", effectiveAt: "" }).effectiveAt,
    ).toBe("Pick the date and time the fee starts");
  });

  it("refuses a date that is not valid or is in the past", () => {
    expect(
      issues({ amount: "60", when: "later", effectiveAt: "2020-13-45T99:99" })
        .effectiveAt,
    ).toBe("Pick a valid date and time");
    expect(
      issues({ amount: "60", when: "later", effectiveAt: "2020-01-01T00:00" })
        .effectiveAt,
    ).toBe("The date must be in the future");
  });

  it("accepts a date in the future", () => {
    expect(
      issues({ amount: "60", when: "later", effectiveAt: "2099-01-01T00:00" }),
    ).toEqual({});
  });
});

describe("istLocalToIso", () => {
  it("reads the picker's time as India Standard Time", () => {
    expect(istLocalToIso("2027-01-01T00:00")).toBe("2027-01-01T00:00:00+05:30");
    expect(new Date(istLocalToIso("2027-01-01T00:00")).toISOString()).toBe(
      "2026-12-31T18:30:00.000Z",
    );
  });
});

describe("toCreatePlatformFeeBody", () => {
  it("sends cents and leaves the start out for 'right away'", () => {
    expect(
      toCreatePlatformFeeBody({
        amount: "49.50",
        when: "now",
        effectiveAt: "",
      }),
    ).toEqual({ feeAmount: 4950 });
  });

  it("sends the start as an ISO time with the IST offset for 'on a date'", () => {
    expect(
      toCreatePlatformFeeBody({
        amount: "60",
        when: "later",
        effectiveAt: "2099-01-01T00:00",
      }),
    ).toEqual({ feeAmount: 6000, effectiveFrom: "2099-01-01T00:00:00+05:30" });
  });

  it("never sends a currency", () => {
    const body = toCreatePlatformFeeBody({
      amount: "0",
      when: "now",
      effectiveAt: "",
    });

    expect(body).toEqual({ feeAmount: 0 });
    expect(body).not.toHaveProperty("currency");
  });
});
