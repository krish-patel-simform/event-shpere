import type { Metadata } from "next";
import { PermissionGate } from "@/src/features/auth";
import { MoneyFlowView } from "@/src/features/platform-revenue";

export const metadata: Metadata = { title: "How the money moves" };

// An explanation for admins, with an example payment: PAYMENT_VIEW_ALL, like the pages it explains.
export default function MoneyFlowPage() {
  return (
    <PermissionGate permissions={["PAYMENT_VIEW_ALL"]}>
      <MoneyFlowView />
    </PermissionGate>
  );
}
