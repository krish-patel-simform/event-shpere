import type { Metadata } from "next";
import { Suspense } from "react";
import { PermissionGate } from "@/src/features/auth";
import { EmailFailureDetail } from "@/src/features/email";

export const metadata: Metadata = { title: "Failed email" };

// Admin only, like the list: reading, retrying and discarding all need EMAIL_FAILURE_MANAGE. A
// guest sees "log in", anyone else without it "no access". The API checks the same permission.
export default function EmailFailureDetailPage(
  props: PageProps<"/admin/email-failures/[jobId]">,
) {
  return (
    <PermissionGate permissions={["EMAIL_FAILURE_MANAGE"]}>
      {/* params is request data: with cacheComponents it must be read inside Suspense. */}
      <Suspense fallback={null}>
        <FailureSection params={props.params} />
      </Suspense>
    </PermissionGate>
  );
}

async function FailureSection({
  params,
}: Pick<PageProps<"/admin/email-failures/[jobId]">, "params">) {
  const { jobId } = await params;
  // Whether this id is a failed email is decided by the API: an unknown or badly formed id is a
  // 404 or 400.
  return <EmailFailureDetail jobId={jobId} />;
}
