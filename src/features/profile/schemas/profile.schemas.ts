import { z } from "zod";
import { roleNameEnum } from "@/src/db/schemas";
import { passwordSchema } from "@/src/features/auth";

//* GET /api/me/profile: the signed-in person's own details. No id anywhere: whose profile it is
// comes from the login. Parsed on the server before responding and again in the browser; unknown
// fields are dropped, so a column added to a query later (password hash, Stripe id) never leaves.
export const profileResponseSchema = z.object({
  firstName: z.string(),
  lastName: z.string(),
  email: z.email(),
  /** Yes/no only: when it was verified is not needed here. */
  emailVerified: z.boolean(),
  /** One role per person. */
  role: z.enum(roleNameEnum.enumValues),
  // From user_profiles. Null when never filled in, or when the account has no such row (accounts
  // created by an admin or organizer do not get one until their first save).
  phone: z.string().nullable(),
  city: z.string().nullable(),
  postalCode: z.string().nullable(),
  avatarUrl: z.string().nullable(),
});
export type ProfileDto = z.infer<typeof profileResponseSchema>;

// The forms of "Profile & settings". Matches the limits of users.first_name / last_name
// (varchar 100), so a long name is an inline error here and not a server error later.
// There is no email field on purpose: the email address cannot be changed, and a value sent
// for it is dropped by the schema (z.object strips unknown keys).
const nameField = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(100, "Use at most 100 characters");

export const profileFormSchema = z.object({
  firstName: nameField("First name"),
  lastName: nameField("Last name"),
});
export type ProfileFormValues = z.infer<typeof profileFormSchema>;

export const changePasswordFormSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, "Enter your current password")
      .max(256, "Use at most 256 characters"),
    // The one password policy of the app (also used by signup and reset).
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1, "Confirm your new password"),
  })
  .refine((values) => values.newPassword === values.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  })
  .refine((values) => values.newPassword !== values.currentPassword, {
    path: ["newPassword"],
    message: "Choose a password that is different from the current one",
  });
export type ChangePasswordFormValues = z.infer<typeof changePasswordFormSchema>;
