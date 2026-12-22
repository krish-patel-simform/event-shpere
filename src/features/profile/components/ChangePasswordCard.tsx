"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { Alert, Button, Card, PasswordField } from "@/src/core/ui";
import {
  changePasswordFormSchema,
  type ChangePasswordFormValues,
  type ChangePasswordResponseDto,
} from "../schemas/profile.schemas";

type ChangePasswordCardProps = {
  /** False when the person may not change their password (no PROFILE_MANAGE). */
  canEdit: boolean;
  /**
   * Changes the password with the checked values and answers how many other sign-ins were ended.
   * If it throws, the card shows why: an ApiError with a `currentPassword` field error is shown
   * on that field, any other ApiError says what the server said (too many tries, changed
   * meanwhile), anything else is a general "couldn't change".
   */
  onSubmit: (
    values: ChangePasswordFormValues,
  ) => Promise<ChangePasswordResponseDto>;
};

/** How long "Your password was changed" stays on screen. */
const CHANGED_MESSAGE_MS = 5000;

const EMPTY_VALUES: ChangePasswordFormValues = {
  currentPassword: "",
  newPassword: "",
  confirmPassword: "",
};

/** "We signed you out of 2 other devices." in the words of the count. */
function otherDevicesNote(count: number): string {
  if (count === 0) return "You are not signed in anywhere else.";
  const devices = count === 1 ? "1 other device" : `${count} other devices`;
  return `We signed you out of ${devices}. You stay signed in here.`;
}

/** Current password, new password and its confirmation. */
export function ChangePasswordCard({
  canEdit,
  onSubmit,
}: ChangePasswordCardProps) {
  // An object, not the bare count: every change stores a NEW one, so changing the password again
  // while the message is still showing (same count, e.g. 0 and 0) restarts its countdown.
  const [changed, setChanged] = useState<{
    otherSessionsSignedOut: number;
  } | null>(null);
  // A failure that is not about one field: what to tell the person.
  const [failure, setFailure] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(changePasswordFormSchema),
    defaultValues: EMPTY_VALUES,
  });

  // The "password was changed" message goes away on its own; leaving the page cancels the timer.
  useEffect(() => {
    if (!changed) return;
    const timer = setTimeout(() => setChanged(null), CHANGED_MESSAGE_MS);
    return () => clearTimeout(timer);
  }, [changed]);

  const submit = handleSubmit(async (values) => {
    setChanged(null);
    setFailure(null);
    try {
      const result = await onSubmit(values);
      // Never keep a password in the form after it was used.
      reset(EMPTY_VALUES);
      setChanged({ otherSessionsSignedOut: result.otherSessionsSignedOut });
    } catch (error) {
      // A wrong current password is a 400 on that field: shown under the box, not as an alert.
      const wrongCurrent =
        error instanceof ApiError
          ? error.fieldErrors.currentPassword?.[0]
          : undefined;
      if (wrongCurrent) {
        setError(
          "currentPassword",
          { message: wrongCurrent },
          { shouldFocus: true },
        );
        return;
      }
      // Too many wrong tries (429) and "changed meanwhile" (409) have a message worth showing.
      setFailure(
        error instanceof ApiError &&
          (error.status === 429 || error.status === 409)
          ? error.message
          : "Nothing was changed. Try again in a moment.",
      );
    }
  });

  return (
    <Card
      title="Change password"
      description="Choose a new password for signing in"
    >
      {canEdit ? (
        <form noValidate onSubmit={submit} className="max-w-lg space-y-4">
          {changed && (
            <Alert tone="success" title="Your password was changed">
              {otherDevicesNote(changed.otherSessionsSignedOut)}
            </Alert>
          )}
          {failure && (
            <Alert tone="error" title="We couldn't change your password">
              {failure}
            </Alert>
          )}
          <PasswordField
            label="Current password"
            autoComplete="current-password"
            error={errors.currentPassword?.message}
            readOnly={isSubmitting}
            {...register("currentPassword")}
          />
          <PasswordField
            label="New password"
            autoComplete="new-password"
            hint="At least 8 characters, with an uppercase letter, a lowercase letter, a number and a special character."
            error={errors.newPassword?.message}
            readOnly={isSubmitting}
            {...register("newPassword")}
          />
          <PasswordField
            label="Confirm new password"
            autoComplete="new-password"
            error={errors.confirmPassword?.message}
            readOnly={isSubmitting}
            {...register("confirmPassword")}
          />
          <Button type="submit" isPending={isSubmitting}>
            {isSubmitting ? "Updating…" : "Update password"}
          </Button>
        </form>
      ) : (
        <Alert tone="info">Your account cannot change its password here.</Alert>
      )}
    </Card>
  );
}
