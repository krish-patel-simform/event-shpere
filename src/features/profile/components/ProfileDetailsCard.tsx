"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { roleLabel } from "@/src/core/auth/role-label";
import { Alert, Avatar, Badge, Button, Card, TextField } from "@/src/core/ui";
import {
  profileFormSchema,
  type ProfileFormValues,
} from "../schemas/profile.schemas";
import type { ProfileDetails, ProfilePhoto } from "../types/profile";
import { toProfileFormValues } from "../utils/profile-form";
import { AvatarControls } from "./AvatarControls";

/** How long "Your profile was saved" stays on screen. */
const SAVED_MESSAGE_MS = 5000;

type ProfileDetailsCardProps = {
  profile: ProfileDetails;
  /** False when the person may only look (no PROFILE_MANAGE): fields are read-only, no button. */
  canEdit: boolean;
  /** Saves the checked values. If it throws, the card says the save failed. */
  onSubmit: (values: ProfileFormValues) => void | Promise<void>;
  /** The picture, and what can be done with it (nothing for an organizer or an admin). */
  photo: ProfilePhoto;
  /**
   * Phone, city and postal code: only an attendee has them. For anyone else the boxes are not
   * there at all, and the card's form holds no value for them.
   */
  showPersonalDetails: boolean;
};

/**
 * Name, role and email of the signed-in person, their photo, and the form to change their name,
 * and (an attendee only) phone, city and postal code. The email address is shown but disabled: it
 * cannot be changed.
 */
export function ProfileDetailsCard({
  profile,
  canEdit,
  onSubmit,
  photo,
  showPersonalDetails,
}: ProfileDetailsCardProps) {
  // Not a boolean: every successful save stores a NEW object, so saving again while the message is
  // still showing is seen as a change and restarts its countdown (`true` → `true` would not be).
  const [saved, setSaved] = useState<object | null>(null);
  const [failed, setFailed] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: toProfileFormValues(profile),
  });

  // The saved profile can change while this page stays open: the name saved on the speaker page
  // (one name, shared by both pages) reaches here as a new `profile`. A form only reads its starting
  // values once, so without this it would keep showing the old name. They are taken over when the
  // person is NOT in the middle of editing (never over what they typed); if they are, it happens
  // as soon as they save, because `isDirty` changes.
  const appliedProfile = useRef(profile);
  useEffect(() => {
    if (appliedProfile.current === profile || isDirty) return;
    appliedProfile.current = profile;
    reset(toProfileFormValues(profile));
  }, [profile, isDirty, reset]);

  // The "saved" message goes away on its own. The timer belongs to this effect: a new save starts a
  // fresh countdown, and leaving the page cancels it.
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(null), SAVED_MESSAGE_MS);
    return () => clearTimeout(timer);
  }, [saved]);

  const fullName = `${profile.firstName} ${profile.lastName}`;

  const submit = handleSubmit(async (values) => {
    setSaved(null);
    setFailed(false);
    try {
      await onSubmit(values);
      // The boxes now show what was saved (trimmed), and "not changed" is measured from here.
      reset(values);
      setSaved({});
    } catch {
      setFailed(true);
    }
  });

  return (
    <Card title="Profile" description="The name other people see">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-4">
          <Avatar
            name={fullName}
            src={photo.kind === "none" ? null : photo.url}
            className="size-16 text-xl"
          />
          <div className="min-w-0 flex-1 basis-60">
            <p className="break-words text-lg font-semibold">{fullName}</p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <Badge tone="brand">{roleLabel(profile.role)}</Badge>
            </div>
            {photo.kind !== "none" && (
              <AvatarControls
                hasPhoto={photo.url !== null}
                photoState={
                  photo.kind === "speaker"
                    ? photo.isLoading
                      ? "loading"
                      : photo.isError
                        ? "error"
                        : undefined
                    : undefined
                }
                canEdit={canEdit}
                onUpload={photo.upload}
                // A speaker's photo has no "remove": it is replaced.
                onRemove={photo.kind === "account" ? photo.remove : undefined}
                note={
                  photo.kind === "speaker"
                    ? "This is also your public speaker photo."
                    : undefined
                }
              />
            )}
          </div>
        </div>

        <form noValidate onSubmit={submit} className="space-y-4">
          {saved && (
            <Alert tone="success" title="Your profile was saved">
              The new details are used across the app.
            </Alert>
          )}
          {failed && (
            <Alert tone="error" title="We couldn't save your profile">
              Nothing was changed. Try again in a moment.
            </Alert>
          )}
          {!canEdit && (
            <Alert tone="info">Your account cannot change these details.</Alert>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="First name"
              autoComplete="given-name"
              error={errors.firstName?.message}
              readOnly={!canEdit || isSubmitting}
              {...register("firstName")}
            />
            <TextField
              label="Last name"
              autoComplete="family-name"
              error={errors.lastName?.message}
              readOnly={!canEdit || isSubmitting}
              {...register("lastName")}
            />
            {/* Disabled, not just read-only: the email address is the login and is never changed.
                It is not a form field, so it is never part of what is saved. */}
            <TextField
              label="Email address"
              type="email"
              value={profile.email}
              readOnly
              disabled
              hint={
                <>
                  {profile.emailVerified && (
                    <Badge tone="success" className="mr-1.5">
                      Verified
                    </Badge>
                  )}
                  Your email address cannot be changed.
                </>
              }
              className="sm:col-span-2"
            />
            {/* An attendee's details: nobody else has them, so nobody else sees the boxes. */}
            {showPersonalDetails && (
              <>
                <TextField
                  label="Phone"
                  type="tel"
                  autoComplete="tel"
                  placeholder="Optional"
                  error={errors.phone?.message}
                  readOnly={!canEdit || isSubmitting}
                  className="sm:col-span-2"
                  {...register("phone")}
                />
                <TextField
                  label="City"
                  autoComplete="address-level2"
                  placeholder="Optional"
                  error={errors.city?.message}
                  readOnly={!canEdit || isSubmitting}
                  {...register("city")}
                />
                <TextField
                  label="Postal code"
                  autoComplete="postal-code"
                  placeholder="Optional"
                  error={errors.postalCode?.message}
                  readOnly={!canEdit || isSubmitting}
                  {...register("postalCode")}
                />
              </>
            )}
          </div>
          {canEdit && (
            <div className="flex justify-end">
              <Button type="submit" isPending={isSubmitting}>
                {isSubmitting ? "Saving…" : "Save profile"}
              </Button>
            </div>
          )}
        </form>
      </div>
    </Card>
  );
}
