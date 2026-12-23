"use client";

import { Alert, Button } from "@/src/core/ui";
import { useHasPermission } from "@/src/features/auth";
import { useChangeMyPassword } from "../hooks/useChangeMyPassword";
import { useGetMyProfile } from "../hooks/useGetMyProfile";
import { useProfilePhoto } from "../hooks/useProfilePhoto";
import { useUpdateMyProfile } from "../hooks/useUpdateMyProfile";
import { toUpdateProfileBody } from "../utils/profile-form";
import { ProfileSettings } from "./ProfileSettings";

/** The title shared by the loading and error views (the loaded page draws its own). */
function PageFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Profile & settings</h1>
        <p className="text-muted">
          Manage your profile, sign-in details and preferences.
        </p>
      </div>
      {children}
    </div>
  );
}

/**
 * "Profile & settings" of the signed-in person, on their real details (GET /api/me/profile).
 * Loading shows a skeleton, a failure shows the error with "Try again"; the page itself
 * (ProfileSettings) only ever gets a loaded profile. Never the previous or a sample person.
 */
export function MyProfile() {
  const query = useGetMyProfile();
  const update = useUpdateMyProfile();
  const { changeMyPassword } = useChangeMyPassword();
  // The picture, and what may be done with it, depends on who is signed in (see useProfilePhoto).
  const photo = useProfilePhoto(query.data);
  // Phone, city and postal code are an attendee's: only then are they part of what is saved.
  const includePersonal = useHasPermission("PROFILE_PERSONAL_MANAGE");

  if (query.isPending) {
    return (
      <PageFrame>
        <div
          role="status"
          aria-label="Loading your profile"
          className="animate-pulse space-y-4 rounded-lg border border-line bg-surface p-6 motion-reduce:animate-none"
        >
          <div className="flex items-center gap-4">
            <div className="size-16 rounded-full bg-surface-subtle" />
            <div className="h-5 w-48 rounded bg-surface-subtle" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {[0, 1, 2, 3].map((field) => (
              <div key={field} className="h-11 rounded bg-surface-subtle" />
            ))}
          </div>
        </div>
      </PageFrame>
    );
  }

  if (query.isError) {
    return (
      <PageFrame>
        <Alert tone="error" title="We couldn't load your profile">
          {query.error.message}
          <Button
            variant="secondary"
            className="mt-3"
            onClick={() => void query.refetch()}
          >
            Try again
          </Button>
        </Alert>
      </PageFrame>
    );
  }

  return (
    <ProfileSettings
      profile={query.data}
      // The card shows "saved" or "couldn't save" from whether this resolves or throws.
      onSaveProfile={async (values) => {
        await update.mutateAsync(
          toUpdateProfileBody(values, { includePersonal }),
        );
      }}
      // Resolves with how many other sign-ins were ended; a wrong current password throws an
      // ApiError with a field error, which the card shows under that field.
      onChangePassword={changeMyPassword}
      // A refused photo throws an ApiError whose message the controls show; the page and the top
      // bar update themselves from the hooks behind it.
      photo={photo}
    />
  );
}
