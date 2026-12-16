import type { Metadata } from "next";
import { PermissionGate } from "@/src/features/auth";
import { AdminEmailFailures } from "@/src/features/email";

export const metadata: Metadata = { title: "Email failures" };

// Admin only: the list is read with EMAIL_FAILURE_MANAGE. A guest sees "log in", anyone else
// without it "no access". The API checks the same permission.
export default function AdminEmailFailuresPage() {
  return (
    <PermissionGate permissions={["EMAIL_FAILURE_MANAGE"]}>
      <AdminEmailFailures />
    </PermissionGate>
  );
}
