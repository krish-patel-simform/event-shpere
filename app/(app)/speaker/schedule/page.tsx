import type { Metadata } from "next";
import { PermissionGate } from "@/src/features/auth";
import { SpeakerSchedule } from "@/src/features/sessions";

export const metadata: Metadata = { title: "My schedule" };

// Speakers only: SPEAKER_MANAGE_OWN. A guest sees "log in", anyone else without it "no access".
// The API checks the same permission, and whose schedule it is comes from the login.
export default function SpeakerSchedulePage() {
  return (
    <PermissionGate permissions={["SPEAKER_MANAGE_OWN"]}>
      <SpeakerSchedule />
    </PermissionGate>
  );
}
