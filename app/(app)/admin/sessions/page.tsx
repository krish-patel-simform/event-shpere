import type { Metadata } from "next";
import { PermissionGate } from "@/src/features/auth";
import { ManageSessions } from "@/src/features/sessions";

export const metadata: Metadata = { title: "Manage sessions" };

// Admin only (EVENT_MANAGE_ALL, like Manage events). Read-only: it lists every session through
// GET /api/admin/sessions, and a row opens the session's own page. The API checks again.
export default function AdminSessionsPage() {
  return (
    <PermissionGate permissions={["EVENT_MANAGE_ALL"]}>
      <ManageSessions />
    </PermissionGate>
  );
}
