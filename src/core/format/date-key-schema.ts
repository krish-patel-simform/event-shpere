import { z } from "zod";
import { fromDateKey } from "./date-key";

/**
 * A calendar day written "2026-12-09", a real one ("2026-02-31" is refused). It is an IST day:
 * the agenda and the speaker's schedule show IST times. Shared by every API that takes a `date`.
 */
export const dateKeySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must look like 2026-12-09")
  .refine((value) => fromDateKey(value) !== null, "Date is not a real day");
