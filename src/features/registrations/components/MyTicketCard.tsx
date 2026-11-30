"use client";

import Link from "next/link";
import {
  formatEventDates,
  formatZonedDateTime,
  thumbDate,
} from "@/src/core/format/format-zoned";
import { Badge, Button, buttonStyles, cn } from "@/src/core/ui";
import { checkoutPath } from "@/src/features/payments";
import { publicEventPath } from "../routes";
import type { MyTicketDto } from "../schemas/registrations.schemas";
import { bookedSessionsLabel, myTicketState } from "../utils/my-ticket-state";
import { RefundNote } from "./RefundNote";

const dot = (
  <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
);

/**
 * One row of "My tickets": the date block, the event, the ticket's status, its code and the
 * booked sessions, and what can be done with it. The parent owns the dialogs (show ticket,
 * cancel), so a row only asks for them.
 */
export function MyTicketCard({
  ticket,
  now,
  onShowTicket,
  onCancel,
}: {
  ticket: MyTicketDto;
  now: Date;
  onShowTicket: (ticket: MyTicketDto) => void;
  onCancel: (ticket: MyTicketDto) => void;
}) {
  const { registration, event } = ticket;
  const state = myTicketState(ticket, now);
  const thumb = thumbDate(event.startAt, event.timezone);
  const eventHref = publicEventPath(event.slug);
  const live = state.kind === "registered";
  const place =
    event.venueName && event.venueCity
      ? `${event.venueName}, ${event.venueCity}`
      : (event.venueName ?? "Online");

  return (
    <li className="flex flex-wrap items-start gap-4 border-b border-line p-4 last:border-b-0 sm:p-5">
      <div
        aria-hidden="true"
        className="w-14 flex-none overflow-hidden rounded-md border border-line text-center"
      >
        <span className="block bg-surface-subtle py-0.5 text-[11px] font-bold text-danger">
          {thumb.month}
        </span>
        <span className="block py-1 text-xl font-semibold">{thumb.day}</span>
      </div>

      <div className="min-w-0 flex-[1_1_16rem] space-y-1.5">
        <h3 className="font-semibold">
          <Link href={eventHref} className="hover:underline">
            {event.title}
          </Link>
        </h3>
        <p className="text-sm text-muted">
          {formatEventDates(event.startAt, event.endAt, event.timezone, {
            weekday: true,
          })}{" "}
          · {place}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {state.kind === "registered" && (
            <>
              <Badge tone="success">{dot}Registered</Badge>
              <span className="text-sm text-muted">{state.when}</span>
            </>
          )}
          {state.kind === "payment_pending" && (
            <>
              <Badge tone="warning">{dot}Payment pending</Badge>
              <span className="text-sm text-muted">
                Seat held until{" "}
                {formatZonedDateTime(state.payment.expiresAt, event.timezone)}
              </span>
            </>
          )}
          {state.kind === "hold_ended" && (
            <Badge tone="neutral">{dot}Seat hold ended</Badge>
          )}
          {(state.kind === "cancelled" || state.kind === "event_cancelled") && (
            <Badge tone="danger">{dot}Registration cancelled</Badge>
          )}
          {state.kind === "event_cancelled" && (
            <Badge tone="neutral">Event cancelled</Badge>
          )}
        </div>
        {state.kind === "event_cancelled" && (
          <p className="text-sm text-muted">
            The organiser cancelled this event, so your registration and seats
            were cancelled.
          </p>
        )}
        {state.kind === "cancelled" && (
          <p className="text-sm text-muted">
            You cancelled this registration. A new ticket code is issued if you
            register again.
          </p>
        )}
        {state.kind === "payment_pending" && (
          <p className="text-sm text-muted">
            Your ticket code is issued as soon as the payment is confirmed. If
            you do not pay in time, the seat is released and nothing is charged.
          </p>
        )}
        {state.kind === "hold_ended" && (
          <p className="text-sm text-muted">
            Nothing was charged. The seat went back to the pool.
          </p>
        )}
        {registration.ticketCode && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted">
              Ticket code
            </span>
            <span
              className={cn(
                "font-mono font-semibold tracking-wider",
                !live && "text-muted line-through",
              )}
            >
              {registration.ticketCode}
            </span>
            {live && (
              <span className="text-muted">
                {bookedSessionsLabel(ticket.bookedSessionCount)}
              </span>
            )}
          </p>
        )}
        {state.kind === "registered" && state.paidTicket && state.canCancel && (
          <p className="text-sm text-muted">
            Cancelling refunds the ticket price. The platform fee is not
            refunded.
          </p>
        )}
        {(state.kind === "cancelled" || state.kind === "event_cancelled") && (
          <RefundNote refund={registration.refund} />
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {live && (
          <Button variant="primary" onClick={() => onShowTicket(ticket)}>
            Show ticket
          </Button>
        )}
        {state.kind === "payment_pending" && (
          <Link
            href={checkoutPath(event.slug, state.payment.id)}
            className={buttonStyles({ variant: "primary" })}
          >
            Complete payment
          </Link>
        )}
        <Link
          href={eventHref}
          className={buttonStyles({ variant: "secondary" })}
        >
          View event
        </Link>
        {(state.kind === "cancelled" || state.kind === "hold_ended") &&
          state.canRegisterAgain && (
            <Link
              href={eventHref}
              className={buttonStyles({ variant: "secondary" })}
            >
              Register again
            </Link>
          )}
        {live && state.canCancel && (
          <button
            type="button"
            onClick={() => onCancel(ticket)}
            aria-label={`Cancel registration for ${event.title}`}
            className="px-2 text-sm font-semibold text-danger hover:underline"
          >
            Cancel registration
          </button>
        )}
      </div>
    </li>
  );
}
