import "server-only";
import { z } from "zod";

// The ONLY file that calls Google's Calendar REST API (events.insert / update / delete) with
// plain fetch. Every response is parsed with Zod: we trust nothing Google sends until it matches.
// https://developers.google.com/workspace/calendar/api/v3/reference/events

const CALENDAR_API = "https://www.googleapis.com/calendar/v3";
const REQUEST_TIMEOUT_MS = 10_000;

/** The event we send. Only the fields we set; Google fills in the rest. */
export type GoogleEventBody = {
  summary: string;
  location?: string;
  description?: string;
  /** ISO times with a UTC "Z": no time zone name is needed, Google shows them in the person's own. */
  start: { dateTime: string };
  end: { dateTime: string };
  /** Private to our app: lets us recognise our own events in Google later. */
  extendedProperties: { private: { eventsphereSessionId: string } };
};

/** Google answered with an error status. `status` tells the caller what to do (see the helpers below). */
export class GoogleApiError extends Error {
  constructor(
    readonly status: number,
    readonly operation: "insert" | "update" | "delete",
  ) {
    // No response body in the message: it can echo the event (title, location).
    super(`Google Calendar ${operation} failed with status ${status}`);
    this.name = "GoogleApiError";
  }
}

/** 404 / 410: the event is not in the calendar (the person deleted it in Google). */
export function isEventGone(error: unknown): boolean {
  return (
    error instanceof GoogleApiError &&
    (error.status === 404 || error.status === 410)
  );
}

const createdEventSchema = z.object({ id: z.string().min(1) });

async function callGoogle(
  operation: "insert" | "update" | "delete",
  accessToken: string,
  method: "POST" | "PUT" | "DELETE",
  path: string,
  body?: GoogleEventBody,
): Promise<Response> {
  const response = await fetch(`${CALENDAR_API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(body && { "Content-Type": "application/json" }),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) throw new GoogleApiError(response.status, operation);
  return response;
}

const eventsPath = (calendarId: string) =>
  `/calendars/${encodeURIComponent(calendarId)}/events`;

export const googleCalendarClient = {
  isEventGone,

  /** Creates an event. Returns the id Google gave it: the only way to find it again. */
  async insertEvent(
    accessToken: string,
    calendarId: string,
    body: GoogleEventBody,
  ): Promise<string> {
    const response = await callGoogle(
      "insert",
      accessToken,
      "POST",
      eventsPath(calendarId),
      body,
    );
    return createdEventSchema.parse(await response.json()).id;
  },

  /** Replaces an event with `body`. Throws GoogleApiError 404/410 when the event no longer exists. */
  async updateEvent(
    accessToken: string,
    calendarId: string,
    eventId: string,
    body: GoogleEventBody,
  ): Promise<void> {
    await callGoogle(
      "update",
      accessToken,
      "PUT",
      `${eventsPath(calendarId)}/${encodeURIComponent(eventId)}`,
      body,
    );
  },

  /** Deletes an event. An event that is already gone (404/410) counts as deleted. */
  async deleteEvent(
    accessToken: string,
    calendarId: string,
    eventId: string,
  ): Promise<void> {
    try {
      await callGoogle(
        "delete",
        accessToken,
        "DELETE",
        `${eventsPath(calendarId)}/${encodeURIComponent(eventId)}`,
      );
    } catch (error) {
      if (!isEventGone(error)) throw error;
    }
  },
};

export type GoogleCalendarClient = typeof googleCalendarClient;
