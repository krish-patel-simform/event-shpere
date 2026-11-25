import type { Metadata } from "next";
import { PermissionGate } from "@/src/features/auth";
import { AdminPlatformFee } from "@/src/features/payments";

export const metadata: Metadata = { title: "Platform fee" };

// Admin only: the fee is read and changed with PLATFORM_FEE_MANAGE. A guest sees "log in", anyone
// else without it "no access". The API checks the same permission.
export default function AdminPlatformFeePage() {
  return (
    <PermissionGate permissions={["PLATFORM_FEE_MANAGE"]}>
      <AdminPlatformFee />
    </PermissionGate>
  );
}
