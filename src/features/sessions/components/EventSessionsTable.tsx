import {
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Pencil,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import {
  Badge,
  ActionMenu,
  Button,
  ClickableRow,
  cn,
  type ActionMenuItem,
} from "@/src/core/ui";
import { publicSessionHref, type EventDisplayStatus } from "../../events";
import {
  eventSessionEditHref,
  eventSessionHref,
  type SessionStep,
} from "../routes";
import type { SessionDto } from "../schemas/sessions.schemas";
import {
  hasPublicPage,
  sessionDay,
  sessionPlace,
  sessionPrice,
  sessionTimes,
  SESSION_MODE_LABELS,
  SESSION_STATUS_META,
  SESSION_TYPE_LABELS,
  speakerNames,
} from "../utils/organizer-session-display";

const TH = "px-4 py-2.5 font-semibold";

/** The steps of the edit form, as the row menu offers them. */
const EDIT_STEPS: {
  step: SessionStep;
  label: string;
  icon: LucideIcon;
}[] = [
  { step: "details", label: "Edit details & speakers", icon: Pencil },
  { step: "content", label: "Edit content", icon: FileText },
  { step: "cover", label: "Cover image", icon: ImageIcon },
];

/**
 * The organizer's sessions of one event, one row each. A click on the row (or its title) opens the
 * session's page: its facts and who booked a seat, for every session, also a cancelled one or one
 * of an event that has ended. Editing is an explicit action in the "⋮" menu (and on that page),
 * only while the session can still change: a cancelled session, or any session of an event that
 * can no longer change, has no edit and no cancel. The menu still offers "View public page" when
 * that page exists (an event that has ended keeps its public pages).
 */
export function EventSessionsTable({
  eventId,
  eventSlug,
  eventStatus,
  sessions,
  timezone,
  canEdit,
  onCancel,
}: {
  eventId: string;
  /** The event's public link, for "View public page". */
  eventSlug: string;
  /** A draft event has no public pages yet. */
  eventStatus: EventDisplayStatus;
  sessions: readonly SessionDto[];
  /** The event's own zone: times are shown in it, not in the viewer's. */
  timezone: string;
  /** The event is still a draft or published. */
  canEdit: boolean;
  onCancel: (session: SessionDto) => void;
}) {
  /** What the row's "⋮" menu offers; empty = no menu. */
  function rowActions(
    session: SessionDto,
    editable: boolean,
  ): ActionMenuItem[] {
    // First: what the row click does, said out loud for keyboard and screen-reader users.
    const items: ActionMenuItem[] = [
      {
        label: session.requiresRegistration
          ? "View session & attendees"
          : "View session",
        icon: Users,
        href: eventSessionHref(eventId, session.id),
      },
      ...(editable
        ? EDIT_STEPS.map(({ step, label, icon }, index) => ({
            label,
            icon,
            href: eventSessionEditHref(eventId, session.id, step),
            separatorBefore: index === 0,
          }))
        : []),
    ];
    if (hasPublicPage(session, eventStatus)) {
      items.push({
        label: "View public page",
        icon: ExternalLink,
        href: publicSessionHref(eventSlug, session.id),
        newTab: true,
        separatorBefore: true,
      });
    }
    if (editable) {
      items.push({
        label: "Cancel session",
        icon: X,
        tone: "danger",
        separatorBefore: true,
        onSelect: () => onCancel(session),
      });
    }
    return items;
  }

  return (
    <div className="relative overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">Sessions of this event</caption>
        <thead className="bg-surface-subtle text-left text-xs uppercase tracking-wide text-muted">
          <tr>
            <th scope="col" className={TH}>
              Session
            </th>
            <th scope="col" className={cn(TH, "whitespace-nowrap")}>
              When
            </th>
            <th scope="col" className={TH}>
              Where
            </th>
            <th scope="col" className={TH}>
              Speakers
            </th>
            <th scope="col" className={TH}>
              Price
            </th>
            <th scope="col" className={TH}>
              Status
            </th>
            <th scope="col" className={TH}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {sessions.map((session) => {
            const status = SESSION_STATUS_META[session.status];
            const editable = canEdit && session.status !== "cancelled";
            const day = sessionDay(session, timezone);
            const times = sessionTimes(session, timezone);
            const actions = rowActions(session, editable);
            return (
              <ClickableRow
                key={session.id}
                className={cn(
                  "border-t border-line align-middle",
                  session.status === "cancelled" && "text-muted",
                )}
              >
                <td className="min-w-56 px-4 py-3">
                  <Link
                    href={eventSessionHref(eventId, session.id)}
                    data-row-link
                    className="font-semibold hover:underline"
                  >
                    {session.title}
                  </Link>
                  <p className="text-muted">
                    {SESSION_TYPE_LABELS[session.type]} ·{" "}
                    {SESSION_MODE_LABELS[session.mode]}
                  </p>
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  {day && times ? (
                    <>
                      {day}
                      <p className="text-muted">{times}</p>
                    </>
                  ) : (
                    <span className="text-muted">Not scheduled yet</span>
                  )}
                </td>
                <td className="px-4 py-3">{sessionPlace(session)}</td>
                <td className="min-w-40 px-4 py-3">{speakerNames(session)}</td>
                <td className="whitespace-nowrap px-4 py-3">
                  {sessionPrice(session)}
                </td>
                <td className="px-4 py-3">
                  <Badge tone={status.tone}>
                    <span
                      aria-hidden="true"
                      className="size-1.5 rounded-full bg-current"
                    />
                    {status.label}
                  </Badge>
                </td>
                <td className="px-4 py-3 text-right">
                  {(editable || actions.length > 0) && (
                    <div className="flex items-center justify-end gap-2">
                      {editable && (
                        <Button
                          variant="secondary"
                          className="text-danger"
                          aria-label={`Cancel ${session.title}`}
                          onClick={() => onCancel(session)}
                        >
                          <X aria-hidden="true" className="size-4" />
                          Cancel
                        </Button>
                      )}
                      {actions.length > 0 && (
                        <ActionMenu
                          label={`Actions for ${session.title}`}
                          items={actions}
                        />
                      )}
                    </div>
                  )}
                </td>
              </ClickableRow>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
