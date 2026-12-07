import { PERMISSION } from "@/src/core/auth/permission-catalog";
import {
  ForbiddenError,
  NotFoundError,
  parseInput,
  route,
} from "@/src/core/http";
import { reportFailure } from "@/src/core/http/report-failure";
import { sessionPollsParams } from "@/src/features/polls";
import { pollService } from "@/src/features/polls/server";

// The platform may cut a function after this many seconds. The stream ends itself a little
// earlier (STREAM_MAX_MS) and the browser reconnects on its own.
export const maxDuration = 60;

const STREAM_MAX_MS = 55_000;
const CHECK_EVERY_MS = 3000;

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

// Live polls of a session over Server-Sent Events. Every few seconds it reads the same list the
// REST route returns (so results appear only when this person may see them) and sends it only
// when it changed. Access is checked BEFORE the stream starts: a person who is not registered
// gets a normal 403 answer, and the browser stops trying.
export const GET = route<{ sessionId: string }>(
  { permission: [PERMISSION.POLL_VIEW], rateLimit: "user-read" },
  async ({ req, params, currentUser }) => {
    const { sessionId } = parseInput(sessionPollsParams, await params);
    await pollService.listPolls(sessionId, currentUser);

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
          let last = "";
          const startedAt = Date.now();

          while (
            open &&
            !req.signal.aborted &&
            Date.now() - startedAt < STREAM_MAX_MS
          ) {
            const polls = await pollService.listPolls(sessionId, currentUser);
            if (!open) break; // the browser left while the read was running
            const snapshot = JSON.stringify(polls); // one line: a raw newline would end the message

            if (snapshot !== last) {
              last = snapshot;
              send(`event: polls\ndata: ${snapshot}\n\n`); // something changed: push it
            } else {
              send(": ping\n\n"); // nothing changed: keep the connection alive
            }
            await waitOrAbort(CHECK_EVERY_MS, req.signal);
          }
        } catch (error) {
          // Access taken away mid-stream (seat cancelled, session gone) is expected: end quietly,
          // the browser reconnects and the check before the stream answers it with a 403/404.
          // Anything else is a real failure: report it, then end the stream the same way.
          if (!(
            error instanceof ForbiddenError || error instanceof NotFoundError
          )) {
            reportFailure("[polls] live stream failed:", error);
          }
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
