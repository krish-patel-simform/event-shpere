import type { Metadata } from "next";
import { PermissionGate } from "@/src/features/auth";
import { AdminNotificationFailures } from "@/src/features/notifications";

export const metadata: Metadata = { title: "Notification failures" };

// Admin only: the list is read with NOTIFICATION_FAILURE_MANAGE. A guest sees "log in", anyone
// else without it "no access". The API checks the same permission.
export default function AdminNotificationFailuresPage() {
  return (
    <PermissionGate permissions={["NOTIFICATION_FAILURE_MANAGE"]}>
      <AdminNotificationFailures />
    </PermissionGate>
  );
}
