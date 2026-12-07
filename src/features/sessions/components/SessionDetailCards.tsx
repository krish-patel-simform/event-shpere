import { CalendarDays, Clock, MapPin } from "lucide-react";
import { formatCount } from "@/src/core/format/format-number";
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  cn,
  DescriptionList,
  SourceBadge,
} from "@/src/core/ui";
import type {
  MySessionDetailDto,
  RegistrationDay,
} from "../schemas/my-sessions.schemas";
import { formatAndLength, mySessionBadge } from "../utils/my-session-display";
import {
  SESSION_MODE_LABELS,
  SESSION_SPEAKER_ROLE_LABELS,
  sessionDay,
  sessionPlace,
  sessionTimes,
} from "../utils/organizer-session-display";
import {
  ALMOST_FULL_PERCENT,
  fillPercent,
  formatDayMonth,
  trendBarHeights,
} from "../utils/session-display";

const NOT_AVAILABLE_NOTE_ID = "session-actions-note";

/**
 * Title, badges, when and where, in the event's own zone. Editing and the live console are shown
 * as not available yet.
 */
export function SessionHeaderCard({
  session,
  now,
}: {
  session: MySessionDetailDto;
  /** The current time (ms): a scheduled session that is over is shown as Completed. */
  now: number;
}) {
  const status = mySessionBadge(session, now);
  const day = sessionDay(session, session.event.timezone);
  const times = sessionTimes(session, session.event.timezone);
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div className="min-w-0 flex-1 basis-96">
          <div className="mb-2.5 flex flex-wrap gap-2">
            <Badge tone={status.tone}>{status.label}</Badge>
            <Badge>{formatAndLength(session)}</Badge>
            <Badge>{SESSION_MODE_LABELS[session.mode]}</Badge>
          </div>
          <h1 className="text-2xl font-semibold leading-snug">
            {session.title}
          </h1>
          <p className="mt-1 text-muted">{session.event.title}</p>
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
            {day && times ? (
              <>
                <MetaItem icon={CalendarDays} text={day} />
                <MetaItem icon={Clock} text={times} />
              </>
            ) : (
              <MetaItem icon={CalendarDays} text="Not scheduled yet" />
            )}
            {session.hallName && (
              <MetaItem icon={MapPin} text={sessionPlace(session)} />
            )}
          </ul>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button
            variant="secondary"
            disabled
            aria-describedby={NOT_AVAILABLE_NOTE_ID}
          >
            Edit details
          </Button>
          <Button disabled aria-describedby={NOT_AVAILABLE_NOTE_ID}>
            Open live console
          </Button>
        </div>
      </div>
      <p id={NOT_AVAILABLE_NOTE_ID} className="mt-3 text-sm text-muted">
        Editing a session and the live console are not available yet.
      </p>
    </Card>
  );
}

function MetaItem({ icon: Icon, text }: { icon: typeof Clock; text: string }) {
  return (
    <li className="flex items-center gap-1.5">
      <Icon aria-hidden="true" className="size-4 text-muted" />
      {text}
    </li>
  );
}

/**
 * The abstract and what attendees will learn. They are the session's content (written by the
 * organizer, kept in the CMS), which this page does not load yet: the card stays, marked Static.
 */
export function AboutCard() {
  return (
    <Card title="About this session" action={<SourceBadge source="static" />}>
      <p className="text-sm text-muted">
        The description, what attendees will learn and the track are part of the
        session&apos;s content. They are not shown on this page yet.
      </p>
    </Card>
  );
}

/** The files for this session. Uploading is not built yet, and the card says so. */
export function MaterialsCard() {
  return (
    <Card
      title="Presentation materials"
      action={<SourceBadge source="static" />}
    >
      <Alert tone="info" title="Uploading files is not available yet">
        Slides cannot be added or replaced from here for now.
      </Alert>
      <p className="mt-4 text-sm text-muted">No files yet.</p>
    </Card>
  );
}

/** The other people presenting this session, with their role. */
export function CoSpeakersCard({ session }: { session: MySessionDetailDto }) {
  const others = session.speakers.filter((person) => !person.isYou);
  return (
    <Card title="Co-speakers">
      {others.length === 0 ? (
        <p className="text-sm text-muted">
          No co-speakers. You are presenting this session on your own.
        </p>
      ) : (
        <ul className="space-y-3">
          {others.map((person) => (
            <li key={person.name} className="flex items-center gap-3">
              <Avatar name={person.name} className="size-10" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{person.name}</p>
                <p className="text-sm text-muted">
                  {SESSION_SPEAKER_ROLE_LABELS[person.role]}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Seats taken, the last days of sign-ups and, once it is over, how many people came. */
export function RegistrationsCard({
  session,
}: {
  session: MySessionDetailDto;
}) {
  const { registrations, attended, registrationTrend, status } = session;

  return (
    <Card title={attended !== null ? "Attendance" : "Registrations"}>
      {attended !== null ? (
        <div>
          <p className="flex items-baseline gap-2">
            <span className="text-3xl font-semibold">
              {formatCount(attended)}
            </span>
            <span className="text-muted">attended</span>
          </p>
          <p className="mt-1 text-sm text-muted">
            {formatCount(registrations.registered)} booked a seat
          </p>
        </div>
      ) : status === "scheduled" ? (
        <SeatsTaken
          title={session.title}
          registered={registrations.registered}
          capacity={registrations.capacity}
        />
      ) : (
        <p className="text-sm text-muted">
          {status === "cancelled"
            ? "This session was cancelled, so it takes no bookings."
            : "Registrations open once the session is scheduled."}
        </p>
      )}
      {registrationTrend.length > 0 && (
        <RegistrationTrend days={registrationTrend} />
      )}
    </Card>
  );
}

function SeatsTaken({
  title,
  registered,
  capacity,
}: {
  title: string;
  registered: number;
  /** null = no hall (online): no seat limit. */
  capacity: number | null;
}) {
  if (capacity === null) {
    return (
      <p className="flex items-baseline gap-2">
        <span className="text-3xl font-semibold">
          {formatCount(registered)}
        </span>
        <span className="text-muted">booked · no seat limit</span>
      </p>
    );
  }
  const percent = fillPercent(registered, capacity);
  const almostFull = percent >= ALMOST_FULL_PERCENT;
  return (
    <div>
      <p className="flex items-baseline gap-2">
        <span className="text-3xl font-semibold">
          {formatCount(registered)}
        </span>
        <span className="text-muted">of {formatCount(capacity)} seats</span>
      </p>
      <div
        role="progressbar"
        aria-label={`Seats taken for ${title}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="my-2.5 h-2 overflow-hidden rounded-full bg-surface-subtle"
      >
        <div
          style={{ width: `${percent}%` }}
          className={cn("h-full", almostFull ? "bg-warning" : "bg-brand")}
        />
      </div>
      <p className="text-sm text-muted">
        {formatCount(Math.max(0, capacity - registered))} seats remaining
        {almostFull && (
          <span className="font-semibold text-warning"> · Almost full</span>
        )}
      </p>
    </div>
  );
}

/** "2026-12-04" is a calendar day, not a moment: shown as "4 Dec" whatever the viewer's zone. */
const dayLabel = (date: string) => formatDayMonth(`${date}T00:00:00.000Z`);

/** Small bar chart of new registrations per day. The numbers are printed, so it reads as text too. */
function RegistrationTrend({ days }: { days: readonly RegistrationDay[] }) {
  const heights = trendBarHeights(days);
  const first = days[0];
  const last = days[days.length - 1];
  const summary = `Daily registrations from ${dayLabel(first.date)} to ${dayLabel(last.date)}: ${days.map((day) => day.count).join(", ")}`;

  return (
    <div className="mt-5">
      <h3 className="mb-2.5 text-sm font-semibold">
        New registrations, last {days.length} days
      </h3>
      <div role="img" aria-label={summary}>
        <div className="flex h-36 items-end gap-2 border-b border-line">
          {days.map((day, index) => (
            <div
              key={day.date}
              aria-hidden="true"
              className="flex h-full flex-1 flex-col items-center justify-end gap-1"
            >
              <span className="text-xs text-muted">{day.count}</span>
              <div
                style={{ height: `${heights[index] * 0.8}%` }}
                className={cn(
                  "w-full rounded-t-sm",
                  index === days.length - 1 ? "bg-brand" : "bg-brand/40",
                )}
              />
            </div>
          ))}
        </div>
        <div
          aria-hidden="true"
          className="mt-1.5 flex gap-2 text-xs text-muted"
        >
          {days.map((day) => (
            <span key={day.date} className="flex-1 text-center">
              {dayLabel(day.date)}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Where and how: the room, the format and the join link of an online session. Layout, check-in
 * and AV details are not stored anywhere yet, so that line is marked Static.
 */
export function LogisticsCard({ session }: { session: MySessionDetailDto }) {
  const items = [
    {
      label: "Room",
      value: session.hallName
        ? `${session.hallName}${
            session.registrations.capacity !== null
              ? ` · ${formatCount(session.registrations.capacity)} seats`
              : ""
          }`
        : "No room (online)",
    },
    { label: "Format", value: SESSION_MODE_LABELS[session.mode] },
    ...(session.onlineUrl
      ? [
          {
            label: "Join link",
            value: (
              <a
                href={session.onlineUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="break-all text-link hover:underline"
              >
                {session.onlineUrl}
              </a>
            ),
          },
        ]
      : []),
  ];
  return (
    <Card title="Room & logistics">
      <DescriptionList labelWidth="sm" items={items} />
      <p className="mt-4 flex flex-wrap items-center gap-2 text-sm text-muted">
        <SourceBadge source="static" />
        Layout, check-in and AV details are shared once the organizers add them.
        They are not shown here yet.
      </p>
    </Card>
  );
}
