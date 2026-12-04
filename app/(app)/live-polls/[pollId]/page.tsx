import type { Metadata } from "next";
import { Suspense } from "react";
import { PermissionGate } from "@/src/features/auth";
import { AttendeePollDetail } from "@/src/features/polls";

export const metadata: Metadata = { title: "Live poll" };

// One poll for an attendee: the answer box while it is open, the results after. The API checks
// POLL_VIEW / POLL_VOTE again and answers 403 REGISTRATION_REQUIRED for someone without a seat in
// the session.
export default function LivePollPage(props: PageProps<"/live-polls/[pollId]">) {
  return (
    <PermissionGate permissions={["POLL_VOTE"]}>
      {/* params is request data: with cacheComponents it must be read inside Suspense. */}
      <Suspense fallback={null}>
        <PollSection params={props.params} />
      </Suspense>
    </PermissionGate>
  );
}

async function PollSection({
  params,
}: Pick<PageProps<"/live-polls/[pollId]">, "params">) {
  const { pollId } = await params;
  return <AttendeePollDetail pollId={pollId} />;
}
