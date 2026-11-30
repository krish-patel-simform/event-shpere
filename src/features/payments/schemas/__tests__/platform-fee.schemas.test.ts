import {
  createPlatformFeeBodySchema,
  PLATFORM_FEE_MAX_AMOUNT,
} from "../platform-fee.schemas";

describe("createPlatformFeeBodySchema", () => {
  it("accepts an amount alone (the fee starts now)", () => {
    expect(createPlatformFeeBodySchema.parse({ feeAmount: 5000 })).toEqual({
      feeAmount: 5000,
    });
  });

  it("accepts 0, which switches the fee off", () => {
    expect(createPlatformFeeBodySchema.parse({ feeAmount: 0 }).feeAmount).toBe(
      0,
    );
  });

  it("accepts the largest allowed fee and an ISO start time", () => {
    const body = createPlatformFeeBodySchema.parse({
      feeAmount: PLATFORM_FEE_MAX_AMOUNT,
      effectiveFrom: "2027-01-01T00:00:00+05:30",
    });
    expect(body.effectiveFrom).toBe("2027-01-01T00:00:00+05:30");
  });

  it.each([
    ["a negative fee", { feeAmount: -1 }],
    ["a fee with decimals", { feeAmount: 50.5 }],
    ["a fee above the limit (rupees typed as paise)", { feeAmount: 100_001 }],
    ["a fee as text", { feeAmount: "5000" }],
    ["no fee", {}],
    ["a start that is not a date", { feeAmount: 5000, effectiveFrom: "soon" }],
    [
      "a start with no time zone",
      { feeAmount: 5000, effectiveFrom: "2027-01-01T00:00:00" },
    ],
  ])("rejects %s", (_label, input) => {
    expect(createPlatformFeeBodySchema.safeParse(input).success).toBe(false);
  });

  it("ignores a currency or creator sent by the client", () => {
    const body = createPlatformFeeBodySchema.parse({
      feeAmount: 5000,
      currency: "USD",
      createdBy: "someone",
    });
    expect(body).toEqual({ feeAmount: 5000 });
  });
});
