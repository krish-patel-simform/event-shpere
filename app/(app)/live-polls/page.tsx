import type { Metadata } from "next";
import { PermissionGate } from "@/src/features/auth";
import { AttendeePollsPage } from "@/src/features/polls";

export const metadata: Metadata = { title: "Live polls" };

// Anyone who can vote (every account has the base user role). Sample data until the polls API is
// wired; the API will check POLL_VOTE and the session booking again.
export default function LivePollsPage() {
  return (
    <PermissionGate permissions={["POLL_VOTE"]}>
      <AttendeePollsPage />
    </PermissionGate>
  );
}
