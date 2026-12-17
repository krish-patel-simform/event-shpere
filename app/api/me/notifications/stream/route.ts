import { z } from "zod";
import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { route } from "@/src/core/http";
import { reportFailure } from "@/src/core/http/report-failure";
import { notificationStreamEventSchema } from "@/src/features/notifications";
import {
  notificationChangeSignal,
  notificationService,
  STREAM_CHECK_EVERY_MS,
  STREAM_MAX_MS,
  STREAM_SAFETY_REFRESH_MS,
} from "@/src/features/notifications/server";

// The platform may cut a function after this many seconds. It must be a literal here (Next reads
// it from the source), so it cannot come from a constant. The stream ends itself a little earlier
// (STREAM_MAX_MS) and the browser reconnects on its own.
export const maxDuration = 60;

/** Waits `ms`, but ends at once when the browser disconnects, so the function is freed early. */
function waitOrAbort(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener("abort", finish, { once: true });
  });
}

// What the browser sends on a reconnect: the id of the last notification it received. Anything
// that is not a uuid is ignored (the stream then starts from the newest notification).
const lastEventIdSchema = z.uuid();

// New notifications of the signed-in person over Server-Sent Events. It is the doorbell pattern the
// live polls use: every second the stream reads ONE small Redis counter (rung by the in-app worker
// when a notification is delivered); only when it moved, or every STREAM_SAFETY_REFRESH_MS, does it
// read Postgres for what arrived after the last notification it sent. It never reads anyone but
// the signed-in person: whose stream this is comes from the login, never from the request.
// Access is checked BEFORE the stream starts, so a person without NOTIFICATION_VIEW gets a normal
// 403 and the browser stops trying.
export const GET = route(
  { permission: [PERMISSION.NOTIFICATION_VIEW], rateLimit: "user-read" },
  async ({ req, currentUser }) => {
    const lastEventId = lastEventIdSchema.safeParse(
      req.headers.get("last-event-id"),
    );
    // The notification this stream continues after (null = the person has none yet).
    let cursor = await notificationService.streamStart(
      currentUser,
      lastEventId.success ? lastEventId.data : undefined,
    );

    const encoder = new TextEncoder();
    // False once the stream is closed or the browser has gone: nothing may be written after it.
    let open = true;
    const stream = new ReadableStream({
      async start(controller) {
        const send = (text: string) => {
          if (!open) return;
          try {
            controller.enqueue(encoder.encode(text));
          } catch {
            open = false; // the browser left between the check and the write
          }
        };
        const close = () => {
          if (!open) return;
          open = false;
          try {
            controller.close();
          } catch {
            // already closed by the other side: nothing left to do
          }
        };

        try {
          send("retry: 3000\n\n"); // how long the browser waits before it reconnects
          // Tells the browser where this stream starts: if it reconnects without having received
          // anything, it sends this id back and nothing that arrives in between is missed.
          if (cursor) send(`id: ${cursor}\n\n`);

          // The doorbell as it was just BEFORE the first read of Postgres, so a bump during that
          // read is seen on the next check instead of being lost.
          let seen = await notificationChangeSignal.read(currentUser.id);
          let readAt = Date.now();
          const startedAt = Date.now();

          while (
            open &&
            !req.signal.aborted &&
            Date.now() - startedAt < STREAM_MAX_MS
          ) {
            await waitOrAbort(STREAM_CHECK_EVERY_MS, req.signal);
            if (!open || req.signal.aborted) break;

            // One Redis read tells whether anything moved; Postgres is read only when it did.
            // Null = Redis cannot answer: then read Postgres on every check, never assume "nothing".
            const counter = await notificationChangeSignal.read(currentUser.id);
            const reload =
              counter === null ||
              counter !== seen ||
              Date.now() - readAt >= STREAM_SAFETY_REFRESH_MS;

            let sent = false;
            if (reload) {
              if (counter !== null) seen = counter;
              const next = await notificationService.streamNext(
                currentUser,
                cursor,
              );
              if (!open) break; // the browser left while the read was running
              readAt = next.hasMore ? 0 : Date.now(); // a full batch: read again at once
              cursor = next.cursor;
              for (const notification of next.items) {
                // Validated like every API answer, so the browser can trust what it parses.
                const event = notificationStreamEventSchema.parse({
                  notification,
                  unreadCount: next.unreadCount,
                });
                send(
                  `id: ${notification.id}\nevent: notification\ndata: ${JSON.stringify(event)}\n\n`,
                );
                sent = true;
              }
            }
            if (!sent) send(": ping\n\n"); // nothing new: keep the connection alive
          }
        } catch (error) {
          // A real failure (database, a bad row): report it without data, then end the stream the
          // same way as the planned end. The browser reconnects and resumes after the last id.
          reportFailure("[notifications] live stream failed:", error);
        } finally {
          close();
        }
      },
      cancel() {
        open = false; // the browser closed the connection
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform", // a proxy must not buffer it
        "X-Accel-Buffering": "no",
      },
    });
  },
);
