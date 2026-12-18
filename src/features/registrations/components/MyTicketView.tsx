"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import {
  formatEventDates,
  formatZonedDateTime,
} from "@/src/core/format/format-zoned";
import { Alert, Badge, Button, buttonStyles, Card } from "@/src/core/ui";
import { checkoutPath } from "@/src/features/payments";
import { useGetMyTicket } from "../hooks/useGetMyTicket";
import { publicEventPath, REGISTRATION_ROUTES } from "../routes";
import { bookedSessionsLabel, myTicketState } from "../utils/my-ticket-state";
import { RefundNote } from "./RefundNote";
import { TicketPass } from "./TicketPass";

const dot = (
  <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
);

/** The back link and the title, shared by the loading, error and loaded views. */
function PageFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-xl space-y-5">
      <Link
        href={REGISTRATION_ROUTES.myTickets}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-link hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        My tickets
      </Link>
      {children}
    </div>
  );
}

/**
 * The page of ONE ticket (/my-tickets/[eventId]): the QR code and the code to show at the
 * entrance, straight away, with the event and where the ticket stands. A notification ("you're
 * registered", "you're checked in") and the "your payment went through" screen open it directly, so
 * nobody has to find the ticket in the list. It reads only the signed-in person's own ticket
 * (another person's, or an event never registered for, is "not found").
 */
export function MyTicketView({ eventId }: { eventId: string }) {
  const query = useGetMyTicket(eventId);

  if (query.isPending) {
    return (
      <PageFrame>
        <div
          role="status"
          aria-label="Loading your ticket"
          className="animate-pulse space-y-4 rounded-lg border border-line bg-surface p-6 motion-reduce:animate-none"
        >
          <div className="h-6 w-2/3 rounded bg-surface-subtle" />
          <div className="h-4 w-1/2 rounded bg-surface-subtle" />
          <div className="mx-auto size-48 rounded bg-surface-subtle" />
        </div>
      </PageFrame>
    );
  }

  if (query.isError) {
    const notFound = query.error.status === 404;
    return (
      <PageFrame>
        <Alert
          tone={notFound ? "info" : "error"}
          title={
            notFound
              ? "We couldn't find this ticket"
              : "We couldn't load your ticket"
          }
        >
          {notFound
            ? "You have no registration for this event, or the link is wrong. Your registrations are listed under My tickets."
            : query.error.message}
          {!notFound && (
            <Button
              variant="secondary"
              className="mt-3"
              onClick={() => void query.refetch()}
            >
              Try again
            </Button>
          )}
        </Alert>
      </PageFrame>
    );
  }

  const ticket = query.data;
  const { registration, event } = ticket;
  const state = myTicketState(ticket, new Date());
  const eventHref = publicEventPath(event.slug);
  const place =
    event.venueName && event.venueCity
      ? `${event.venueName}, ${event.venueCity}`
      : (event.venueName ?? "Online");

  return (
    <PageFrame>
      <Card>
        <div className="space-y-4">
          <header className="space-y-1.5 text-center">
            <h1 className="text-2xl font-semibold">
              <Link href={eventHref} className="hover:underline">
                {event.title}
              </Link>
            </h1>
            <p className="text-sm text-muted">
              {formatEventDates(event.startAt, event.endAt, event.timezone, {
                weekday: true,
              })}{" "}
              · {place}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {state.kind === "registered" && (
                <>
                  <Badge tone="success">{dot}Registered</Badge>
                  <span className="text-sm text-muted">{state.when}</span>
                </>
              )}
              {state.kind === "payment_pending" && (
                <Badge tone="warning">{dot}Payment pending</Badge>
              )}
              {state.kind === "hold_ended" && (
                <Badge tone="neutral">{dot}Seat hold ended</Badge>
              )}
              {(state.kind === "cancelled" ||
                state.kind === "event_cancelled") && (
                <Badge tone="danger">{dot}Registration cancelled</Badge>
              )}
              {state.kind === "event_cancelled" && (
                <Badge tone="neutral">Event cancelled</Badge>
              )}
            </div>
          </header>

          {/* Only a live ticket has a code to show: a held, ended or cancelled one does not work. */}
          {state.kind === "registered" && registration.ticketCode && (
            <>
              <TicketPass ticketCode={registration.ticketCode} />
              <p className="text-center text-sm text-muted">
                {bookedSessionsLabel(ticket.bookedSessionCount)}
              </p>
            </>
          )}
          {state.kind === "payment_pending" && (
            <div className="space-y-3 text-center">
              <p className="text-sm text-muted">
                Your ticket code is issued as soon as the payment is confirmed.
                Your seat is held until{" "}
                {formatZonedDateTime(state.payment.expiresAt, event.timezone)}.
              </p>
              <Link
                href={checkoutPath(event.slug, state.payment.id)}
                className={buttonStyles({ variant: "primary" })}
              >
                Complete payment
              </Link>
            </div>
          )}
          {state.kind === "hold_ended" && (
            <p className="text-center text-sm text-muted">
              Nothing was charged. The seat went back to the pool.
            </p>
          )}
          {state.kind === "cancelled" && (
            <p className="text-center text-sm text-muted">
              You cancelled this registration, so the ticket code no longer
              works.
            </p>
          )}
          {state.kind === "event_cancelled" && (
            <p className="text-center text-sm text-muted">
              The organiser cancelled this event, so your registration and seats
              were cancelled.
            </p>
          )}
          {(state.kind === "cancelled" || state.kind === "event_cancelled") && (
            <RefundNote refund={registration.refund} />
          )}
        </div>

        <div className="mt-5 flex flex-wrap justify-center gap-3 border-t border-line pt-4">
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
                className={buttonStyles({ variant: "primary" })}
              >
                Register again
              </Link>
            )}
        </div>
      </Card>
    </PageFrame>
  );
}
