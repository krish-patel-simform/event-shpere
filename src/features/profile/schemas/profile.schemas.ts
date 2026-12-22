import { z } from "zod";
import { roleNameEnum } from "@/src/db/schemas";
import {
  PHONE_REGEX,
  PHONE_REGEX_MESSAGE,
  passwordSchema,
} from "@/src/features/auth";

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

//* POST and DELETE /api/me/profile/avatar: where the photo is now. Null = no photo (initials).
export const avatarResponseSchema = z.object({
  avatarUrl: z.string().nullable(),
});
export type AvatarResponseDto = z.infer<typeof avatarResponseSchema>;

// The field rules of "Profile & settings", one definition for the form AND the API body. They
// match the column limits (users.first_name / last_name varchar 100, user_profiles.phone 32,
// city 100, postal_code 20), so a too long value is an inline error in the form and not a server
// error later. The phone rule is the one signup uses.
const nameField = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(100, "Use at most 100 characters");

// The contact details may be left empty (they are optional): "" means "none".
const phoneField = z
  .string()
  .trim()
  .refine((value) => value === "" || PHONE_REGEX.test(value), {
    message: PHONE_REGEX_MESSAGE.trim(),
  });
const cityField = z.string().trim().max(100, "Use at most 100 characters");
const postalCodeField = z.string().trim().max(20, "Use at most 20 characters");

// There is no email field in the form or in the body, on purpose: the email address is the login
// and cannot be changed.
export const profileFormSchema = z.object({
  firstName: nameField("First name"),
  lastName: nameField("Last name"),
  phone: phoneField,
  city: cityField,
  postalCode: postalCodeField,
});
export type ProfileFormValues = z.infer<typeof profileFormSchema>;

// A contact detail in the body: a value, or null to clear it ("" is read as null too).
const clearable = <S extends z.ZodType<string>>(field: S) =>
  z
    .union([z.null(), field])
    .transform((value) => (value === "" ? null : value));

//* PATCH /api/me/profile: only the fields that are sent are changed. Strict, so a field this
// route does not own (an email, a role, a status, an id) is a 400 and not silently ignored.
export const updateProfileBodySchema = z
  .strictObject({
    firstName: nameField("First name").optional(),
    lastName: nameField("Last name").optional(),
    phone: clearable(phoneField).optional(),
    city: clearable(cityField).optional(),
    postalCode: clearable(postalCodeField).optional(),
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: "Send at least one field to change",
  });
export type UpdateProfileBody = z.infer<typeof updateProfileBodySchema>;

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

//* PATCH /api/me/password: the same rules as the form, one definition (so they cannot drift). The
// server checks the current password against the stored hash; this only checks the shape. No
// user id: whose password changes comes from the login.
export const changePasswordBodySchema = changePasswordFormSchema;
export type ChangePasswordBody = ChangePasswordFormValues;

// What the page needs to say after a change: how many other sign-ins were ended. The current one
// stays, so the person is not thrown out of the page they are on.
export const changePasswordResponseSchema = z.object({
  otherSessionsSignedOut: z.number().int().min(0),
});
export type ChangePasswordResponseDto = z.infer<
  typeof changePasswordResponseSchema
>;
