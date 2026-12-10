"use client";

import { SearchX, Ticket } from "lucide-react";
import Link from "next/link";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { formatTime } from "@/src/core/format/format-india";
import { formatCount } from "@/src/core/format/format-number";
import { NeedsConnectionNote } from "@/src/core/network/NeedsConnectionNote";
import { useIsOffline } from "@/src/core/network/use-is-offline";
import {
  Alert,
  Breadcrumb,
  Button,
  buttonStyles,
  Card,
  DescriptionList,
  SourceBadge,
  StateMessage,
} from "@/src/core/ui";
import { useCastVote } from "../hooks/useCastVote";
import { useGetPoll } from "../hooks/useGetPoll";
import { usePollsStream } from "../hooks/usePollsStream";
import { useRemoveVote } from "../hooks/useRemoveVote";
import { POLL_ROUTES } from "../routes";
import type { PollDetailDto } from "../schemas/my-polls.schemas";
import { pollVoteState } from "../utils/live-polls";
import { sessionPlace, sessionWhen } from "../utils/my-polls-display";
import { pollErrorMessage } from "../utils/poll-errors";
import { PollOptionBars } from "./PollOptionBars";
import { PollStatusBadge } from "./PollStatusBadge";
import { PollVoteForm } from "./PollVoteForm";

/**
 * One poll for an attendee, read from GET /api/polls/[pollId]: the answer box while it is open
 * and unanswered, the results after. Which of the two shows is decided by the poll alone (open +
 * no vote = answer box). A vote and taking it back are requests; the page shows what the server
 * answers, and results move live while the poll is open (the same stream as the session's tab).
 */
export function AttendeePollDetail({ pollId }: { pollId: string }) {
  const query = useGetPoll(pollId);
  const cast = useCastVote(pollId);
  const remove = useRemoveVote(pollId);
  // Voting and taking a vote back are requests: switched off offline, with the reason shown.
  const offline = useIsOffline();

  // The stream runs only while the poll is open: once it closes there is nothing left to watch.
  usePollsStream(query.data?.sessionId ?? "", query.data?.status === "open");

  if (query.isPending) return <PollSkeleton />;

  if (query.isError) {
    const status =
      query.error instanceof ApiError ? query.error.status : undefined;
    if (status === 403) {
      return (
        <Shell>
          <StateMessage
            icon={Ticket}
            title="Book a seat to see this poll"
            text="Polls are for the people with a seat in the session. An event ticket alone is not enough."
            action={<BackLink />}
          />
        </Shell>
      );
    }
    if (status === 404) {
      return (
        <Shell>
          <StateMessage
            icon={SearchX}
            title="Poll not found"
            text="It may belong to a session you haven’t booked, or it was removed."
            action={<BackLink />}
          />
        </Shell>
      );
    }
    return (
      <Shell>
        <Alert tone="error" title="We couldn't load this poll">
          {pollErrorMessage(query.error)}
          <Button
            variant="secondary"
            onClick={() => void query.refetch()}
            className="mt-3"
          >
            Try again
          </Button>
        </Alert>
      </Shell>
    );
  }

  const poll = query.data;
  const state = pollVoteState(poll);
  const open = poll.status === "open";
  const voters = poll.results?.voters ?? 0;
  const failure = cast.error ?? remove.error;
  const busy = cast.isPending || remove.isPending;

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <Breadcrumb
        items={[
          { label: "Live polls", href: POLL_ROUTES.attendee },
          { label: poll.event.title },
          { label: poll.session.title },
        ]}
      />
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold">
            {state === "to-vote" ? "Vote" : "Results"}
          </h1>
          <SourceBadge source="live" />
        </div>
        <p className="text-muted">
          {state === "to-vote"
            ? "The poll is open now. Choose an answer and submit it."
            : "Here’s how the room voted so far."}
        </p>
      </div>

      {failure && (
        <Alert tone="error" title="That did not work">
          {pollErrorMessage(failure)}
        </Alert>
      )}

      {state === "voted" && open && (
        <Alert tone="success" title="Your vote is in">
          Results update live while the poll is open. You can take your vote
          back until the poll closes.
        </Alert>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Card>
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
              <PollStatusBadge status={poll.status} />
              {poll.type === "single_choice"
                ? "Single choice · pick one"
                : "Multiple choice"}
              {open && poll.results && ` · Live · ${formatCount(voters)} votes`}
              {poll.openedAt &&
                open &&
                ` · Opened ${formatTime(poll.openedAt)}`}
              {/* On an open poll `closedAt` is the planned closing time. */}
              {poll.closedAt &&
                open &&
                ` · Closes ${formatTime(poll.closedAt)}`}
              {poll.closedAt &&
                !open &&
                ` · Closed ${formatTime(poll.closedAt)}`}
            </div>
            <h2 className="text-xl font-semibold">{poll.question}</h2>

            {state === "to-vote" ? (
              <PollVoteForm
                poll={poll}
                isPending={cast.isPending}
                onSubmit={(optionIds) => {
                  remove.reset();
                  cast.mutate(optionIds);
                }}
              />
            ) : poll.results ? (
              <PollOptionBars poll={poll} />
            ) : (
              <p className="text-muted">
                The speaker shows the results once the poll closes.
              </p>
            )}

            {state === "missed" && (
              <p className="text-sm text-muted">
                You didn’t vote in this poll.
              </p>
            )}

            <div className="flex flex-wrap gap-3">
              {open && state === "voted" && (
                <Button
                  variant="secondary"
                  isPending={remove.isPending}
                  disabled={busy || offline}
                  onClick={() => {
                    cast.reset();
                    remove.mutate();
                  }}
                >
                  Remove my vote
                </Button>
              )}
              {open && state === "voted" && (
                <NeedsConnectionNote action="remove your vote" />
              )}
              <BackLink />
            </div>
          </div>
        </Card>

        <AboutCard poll={poll} voters={voters} />
      </div>
    </div>
  );
}

function AboutCard({ poll, voters }: { poll: PollDetailDto; voters: number }) {
  const { event, session } = poll;
  const when = sessionWhen(session, event.timezone);
  return (
    <Card title="About this poll">
      <DescriptionList
        labelWidth="sm"
        items={[
          { label: "Event", value: event.title },
          { label: "Session", value: session.title },
          {
            label: "Speaker",
            value:
              session.speakers.length > 0 ? session.speakers.join(", ") : "—",
          },
          {
            label: "Where",
            value: [sessionPlace(session), when].filter(Boolean).join(" · "),
          },
          {
            label: "So far",
            value: poll.results
              ? `${formatCount(voters)} of ${formatCount(session.roomSize)} people have voted`
              : "Shown after the poll closes",
          },
          {
            label: "Results",
            value: poll.showResults
              ? "Live, while people vote"
              : "After the poll closes",
          },
        ]}
      />
      <p className="mt-4 text-sm text-muted">
        Your vote is anonymous. Only the total for each option is shown.
      </p>
    </Card>
  );
}

function BackLink() {
  return (
    <Link
      href={POLL_ROUTES.attendee}
      className={buttonStyles({ variant: "secondary" })}
    >
      Back to live polls
    </Link>
  );
}

/** The narrow frame of a message (not found, no seat, error): no breadcrumb, no cards. */
function Shell({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto max-w-3xl">{children}</div>;
}

/** What the page looks like while the poll loads: the same two columns, in grey. */
function PollSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading poll"
      className="mx-auto max-w-5xl animate-pulse space-y-5 motion-reduce:animate-none"
    >
      <div className="h-4 w-64 rounded bg-surface-subtle" />
      <div className="h-8 w-40 rounded bg-surface-subtle" />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="h-72 rounded-lg bg-surface-subtle" />
        <div className="h-72 rounded-lg bg-surface-subtle" />
      </div>
    </div>
  );
}
