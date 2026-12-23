"use client";

import { useHasPermission } from "@/src/features/auth";
import type {
  ChangePasswordFormValues,
  ChangePasswordResponseDto,
  ProfileFormValues,
} from "../schemas/profile.schemas";
import type { ProfileDetails, ProfilePhoto } from "../types/profile";
import { AppearanceCard } from "./AppearanceCard";
import { ChangePasswordCard } from "./ChangePasswordCard";
import { ProfileDetailsCard } from "./ProfileDetailsCard";

type ProfileSettingsProps = {
  /** The signed-in person, already loaded (MyProfile fetches it). */
  profile: ProfileDetails;
  /** Saves the profile form (MyProfile sends it to the API). */
  onSaveProfile: (values: ProfileFormValues) => void | Promise<void>;
  /** Changes the password (MyProfile sends it to the API); answers how many other sign-ins ended. */
  onChangePassword: (
    values: ChangePasswordFormValues,
  ) => Promise<ChangePasswordResponseDto>;
  /** The picture and what can be done with it, by who is signed in (see useProfilePhoto). */
  photo: ProfilePhoto;
};

const SECTIONS = [
  { id: "profile", label: "Profile" },
  { id: "security", label: "Sign-in & security" },
  { id: "appearance", label: "Appearance" },
] as const;

/**
 * "Profile & settings": one page for every role, with one role badge. What differs is chosen by
 * permission, never by role name: editing needs PROFILE_MANAGE, and phone, city, postal code and
 * the photo depend on PROFILE_PERSONAL_MANAGE (attendees) or SPEAKER_MANAGE_OWN (speakers).
 * Everything on it works: MyProfile reads and saves it through the API. Settings that are not
 * built yet (email preferences, time zone, two-step sign-in...) are not shown at all.
 */
export function ProfileSettings({
  profile,
  onSaveProfile,
  onChangePassword,
  photo,
}: ProfileSettingsProps) {
  const canManageProfile = useHasPermission("PROFILE_MANAGE");
  // Phone, city and postal code are an attendee's: nobody else sees the boxes.
  const hasPersonalDetails = useHasPermission("PROFILE_PERSONAL_MANAGE");

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Profile & settings</h1>
        <p className="text-muted">
          Manage your profile, sign-in details and preferences.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[14rem_minmax(0,1fr)] lg:items-start">
        <nav
          aria-label="Settings sections"
          className="flex flex-wrap gap-1 rounded-lg border border-line bg-surface p-2 lg:sticky lg:top-20 lg:flex-col"
        >
          {SECTIONS.map((section) => (
            <a
              key={section.id}
              href={`#${section.id}`}
              className="rounded-md px-3 py-2 text-sm font-medium text-muted hover:bg-surface-subtle hover:text-foreground"
            >
              {section.label}
            </a>
          ))}
        </nav>

        <div className="min-w-0 space-y-5">
          <div id="profile" className="scroll-mt-4">
            <ProfileDetailsCard
              profile={profile}
              canEdit={canManageProfile}
              onSubmit={onSaveProfile}
              photo={photo}
              showPersonalDetails={hasPersonalDetails}
            />
          </div>
          <div id="security" className="scroll-mt-4">
            <ChangePasswordCard
              canEdit={canManageProfile}
              onSubmit={onChangePassword}
            />
          </div>
          <div id="appearance" className="scroll-mt-4">
            <AppearanceCard />
          </div>
        </div>
      </div>
    </div>
  );
}
