import type { Metadata } from "next";
import { PermissionGate } from "@/src/features/auth";
import { MyProfile } from "@/src/features/profile";

export const metadata: Metadata = { title: "Profile & settings" };

// Any signed-in person with PROFILE_VIEW. The details are read from the API; saving the forms is
// not wired yet.
export default function ProfilePage() {
  return (
    <PermissionGate permissions={["PROFILE_VIEW"]}>
      <MyProfile />
    </PermissionGate>
  );
}
