import type { Metadata } from "next";
import { Suspense } from "react";
import { PermissionGate } from "@/src/features/auth";
import { SessionDetail, SessionDetailSkeleton } from "@/src/features/sessions";

export const metadata: Metadata = { title: "Session" };

// Speakers only: SPEAKER_MANAGE_OWN. The API checks it again and that the session is the speaker's
// own (someone else's session is a 404).
export default function SessionPage(
  props: PageProps<"/speaker/sessions/[sessionId]">,
) {
  return (
    <PermissionGate permissions={["SPEAKER_MANAGE_OWN"]}>
      {/* params is request data: with cacheComponents it must be read inside Suspense. */}
      <Suspense fallback={<SessionDetailSkeleton />}>
        <SessionSection params={props.params} />
      </Suspense>
    </PermissionGate>
  );
}

async function SessionSection({
  params,
}: Pick<PageProps<"/speaker/sessions/[sessionId]">, "params">) {
  const { sessionId } = await params;
  // Whether this id is one of the speaker's sessions is decided by the API ("Session not found").
  return <SessionDetail sessionId={sessionId} />;
}
