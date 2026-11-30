import { z } from "zod";
import { dollarsToCents, formatMoney } from "../utils/platform-fee-money";
import {
  createPlatformFeeBodySchema,
  PLATFORM_FEE_MAX_AMOUNT,
  type CreatePlatformFeeBody,
} from "./platform-fee.schemas";

// The form keeps every input as text. These rules give the same answers as
// createPlatformFeeBodySchema, with messages written for the person filling the form;
// toCreatePlatformFeeBody then builds the real body and the server schema checks it once more.

/** India has no daylight saving, so a fixed offset is exact. The date picker has no zone. */
const IST_OFFSET = "+05:30";

/** "2027-01-01T00:00" (what the date picker gives, read as IST) to "2027-01-01T00:00:00+05:30". */
export function istLocalToIso(local: string): string {
  const withSeconds = local.length === 16 ? `${local}:00` : local;
  return `${withSeconds}${IST_OFFSET}`;
}

function amountIssue(value: string): string | null {
  if (value === "") return "Enter the fee in dollars";
  if (value.startsWith("-")) return "The fee cannot be negative";
  if (!/^\d+(\.\d*)?$/.test(value)) return "Enter a number, like 50 or 49.50";
  const cents = dollarsToCents(value);
  if (cents === null) return "Use at most 2 decimals (cents)";
  if (cents > PLATFORM_FEE_MAX_AMOUNT) {
    return `The fee cannot be above ${formatMoney(PLATFORM_FEE_MAX_AMOUNT)}`;
  }
  return null;
}

export const feeFormSchema = z
  .object({
    amount: z.string().trim(),
    when: z.enum(["now", "later"]),
    // "YYYY-MM-DDTHH:mm" from the date picker; only used when `when` is "later".
    effectiveAt: z.string().trim(),
  })
  .superRefine((values, ctx) => {
    const issue = amountIssue(values.amount);
    if (issue)
      ctx.addIssue({ code: "custom", path: ["amount"], message: issue });

    if (values.when !== "later") return;
    if (values.effectiveAt === "") {
      ctx.addIssue({
        code: "custom",
        path: ["effectiveAt"],
        message: "Pick the date and time the fee starts",
      });
      return;
    }
    const start = Date.parse(istLocalToIso(values.effectiveAt));
    if (Number.isNaN(start)) {
      ctx.addIssue({
        code: "custom",
        path: ["effectiveAt"],
        message: "Pick a valid date and time",
      });
    } else if (start <= Date.now()) {
      ctx.addIssue({
        code: "custom",
        path: ["effectiveAt"],
        message: "The date must be in the future",
      });
    }
  });

export type FeeFormValues = z.infer<typeof feeFormSchema>;

export const emptyFeeForm: FeeFormValues = {
  amount: "",
  when: "now",
  effectiveAt: "",
};

/** The validated form as the body POST /api/admin/platform-fee takes. */
export function toCreatePlatformFeeBody(
  values: FeeFormValues,
): CreatePlatformFeeBody {
  const feeAmount = dollarsToCents(values.amount);
  if (feeAmount === null) throw new Error("The fee amount was not validated");
  return createPlatformFeeBodySchema.parse({
    feeAmount,
    ...(values.when === "later"
      ? { effectiveFrom: istLocalToIso(values.effectiveAt) }
      : {}),
  });
}
