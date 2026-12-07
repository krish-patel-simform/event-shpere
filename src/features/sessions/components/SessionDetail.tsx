"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { useNow } from "@/src/core/hooks/use-now";
import {
  Alert,
  Breadcrumb,
  Button,
  buttonStyles,
  type BreadcrumbItem,
} from "@/src/core/ui";
import { SessionPollsPanel, type SessionPollContext } from "../../polls";
import { useGetMySession } from "../hooks/useGetMySession";
import { SESSION_ROUTES } from "../routes";
import type { MySessionDetailDto } from "../schemas/my-sessions.schemas";
import {
  sessionDay,
  sessionPlace,
  sessionTimes,
} from "../utils/organizer-session-display";
import {
  AboutCard,
  CoSpeakersCard,
  LogisticsCard,
  MaterialsCard,
  RegistrationsCard,
  SessionHeaderCard,
} from "./SessionDetailCards";
import { SessionDetailSkeleton } from "./SessionDetailSkeleton";
import { SessionTabs } from "./SessionTabs";

const LIST_CRUMB: BreadcrumbItem = {
  label: "My sessions",
  href: SESSION_ROUTES.list,
};

/**
 * One session of the speaker, read from GET /api/me/speaker-sessions/[sessionId]: status and
 * schedule in the event's own zone, co-speakers, seats and the last days of bookings, the room,
 * and the session's polls. A session that is not theirs is a 404 and says so. The description,
 * files and layout details have no source yet, so those cards are marked Static.
 */
export function SessionDetail({ sessionId }: { sessionId: string }) {
  const query = useGetMySession(sessionId);
  const now = useNow(60_000).getTime();

  if (query.isPending) return <SessionDetailSkeleton />;

  if (query.isError) {
    const notFound =
      query.error instanceof ApiError &&
      (query.error.status === 404 || query.error.status === 403);
    return notFound ? (
      <PageFrame crumb="Session not found">
        <Alert tone="warning" title="Session not found">
          This session does not exist, or it is not one of yours.
          <Link
            href={SESSION_ROUTES.list}
            className={buttonStyles({ variant: "secondary" }) + " mt-3"}
          >
            Back to my sessions
          </Link>
        </Alert>
      </PageFrame>
    ) : (
      <PageFrame crumb="Session">
        <Alert tone="error" title="We couldn't load this session">
          {query.error.message}
          <Button
            variant="secondary"
            onClick={() => void query.refetch()}
            className="mt-3"
          >
            Try again
          </Button>
        </Alert>
      </PageFrame>
    );
  }

  const session = query.data;
  return (
    <PageFrame crumb={session.title}>
      <SessionHeaderCard session={session} now={now} />
      <SessionTabs
        mainLabel="Overview"
        main={
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
            <div className="min-w-0 space-y-5">
              <AboutCard />
              <MaterialsCard />
              <CoSpeakersCard session={session} />
            </div>
            <div className="min-w-0 space-y-5">
              <RegistrationsCard session={session} />
              <LogisticsCard session={session} />
            </div>
          </div>
        }
        polls={<SessionPollsPanel context={pollContext(session, now)} />}
      />
    </PageFrame>
  );
}

/** What the Polls tab needs to know about this session, in the event's own time zone. */
function pollContext(
  session: MySessionDetailDto,
  now: number,
): SessionPollContext {
  const { timezone } = session.event;
  const day = sessionDay(session, timezone);
  const times = sessionTimes(session, timezone);
  const running =
    session.status === "scheduled" &&
    session.startAt !== null &&
    session.endAt !== null &&
    Date.parse(session.startAt) <= now &&
    now < Date.parse(session.endAt);
  return {
    sessionId: session.id,
    sessionTitle: session.title,
    eventTitle: session.event.title,
    whenLabel: day && times ? `${day} · ${times}` : "",
    place: session.hallName ? sessionPlace(session) : "",
    timeZone: timezone,
    cancelled: session.status === "cancelled",
    // A poll can be written early but opened only in a published event and a scheduled session.
    eventDraft: session.event.status === "draft",
    sessionDraft: session.status === "draft",
    live: running,
    roomSize: session.registrations.registered,
  };
}

/** The breadcrumb, shared by the error, not-found and loaded views. */
function PageFrame({
  crumb,
  children,
}: {
  crumb: string;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <Breadcrumb items={[LIST_CRUMB, { label: crumb }]} />
      {children}
    </div>
  );
}
