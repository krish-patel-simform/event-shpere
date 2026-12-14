import { PERMISSION } from "@/src/core/auth/permission-catalog";
import {
  ForbiddenError,
  NotFoundError,
  parseInput,
  route,
} from "@/src/core/http";
import { reportFailure } from "@/src/core/http/report-failure";
import { sessionPollsParams } from "@/src/features/polls";
import { pollChangeSignal, pollService } from "@/src/features/polls/server";

// The platform may cut a function after this many seconds. The stream ends itself a little
// earlier (STREAM_MAX_MS) and the browser reconnects on its own.
export const maxDuration = 60;

const STREAM_MAX_MS = 55_000;
// How often the stream looks at the Redis change counters (one cheap read, no database).
const CHECK_EVERY_MS = 1000;
// The full list is read again at least this often even when no counter moved. It catches what the
// counters do not cover: a seat or a session cancelled (access changes) and a lost counter.
const SAFETY_REFRESH_MS = 20_000;
// While Redis cannot answer there are no counters: fall back to reading the list this often.
const REDIS_DOWN_REFRESH_MS = 3000;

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

// Live polls of a session over Server-Sent Events. The list is the same one the REST route
// returns (so results appear only when this person may see them). Every second the stream reads
// the Redis change counters (bumped by pollService on every write); only when they moved, or
// every SAFETY_REFRESH_MS, does it read the list from Postgres again, and it sends the list only
// when it differs from the last one. Access is checked BEFORE the stream starts: a person who is
// not registered gets a normal 403 answer, and the browser stops trying.
export const GET = route<{ sessionId: string }>(
  { permission: [PERMISSION.POLL_VIEW], rateLimit: "user-read" },
  async ({ req, params, currentUser }) => {
    const { sessionId } = parseInput(sessionPollsParams, await params);
    const initialPolls = await pollService.listPolls(sessionId, currentUser);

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

          let polls = initialPolls; // the list the access check already read: send it first
          let last = JSON.stringify(polls); // one line: a raw newline would end the message
          send(`event: polls\ndata: ${last}\n\n`);

          // The change counters as they were just BEFORE `polls` was read; null = never read for
          // this list, so the first tick reads the list once more (nothing can slip in between).
          let seen: string | null = null;
          let listedAt = Date.now();
          const startedAt = Date.now();

          while (
            open &&
            !req.signal.aborted &&
            Date.now() - startedAt < STREAM_MAX_MS
          ) {
            await waitOrAbort(CHECK_EVERY_MS, req.signal);
            if (!open || req.signal.aborted) break;

            // One Redis read tells whether anything moved; Postgres is read only when it did.
            const counters = await pollChangeSignal.read(
              sessionId,
              polls.map((poll) => poll.id),
            );
            const sinceList = Date.now() - listedAt;
            // An open poll whose planned closing time has come: nothing was written, so no counter
            // moved. Reading the list closes it (listPolls settles it and bumps its counter, so
            // the other streams of this session follow) and sends it as closed.
            const hasDue = polls.some(
              (poll) =>
                poll.status === "open" &&
                poll.closedAt !== null &&
                Date.parse(poll.closedAt) <= Date.now(),
            );
            const reload =
              hasDue ||
              (counters === null
                ? sinceList >= REDIS_DOWN_REFRESH_MS // Redis cannot say: read the list ourselves
                : counters !== seen || sinceList >= SAFETY_REFRESH_MS);

            if (reload) {
              const fresh = await pollService.listPolls(sessionId, currentUser);
              if (!open) break; // the browser left while the read was running
              const sameSet =
                fresh.length === polls.length &&
                fresh.every((poll, i) => poll.id === polls[i]?.id);
              // A different set of polls means the counters we read cover other polls: read them
              // again on the next tick instead of trusting them.
              seen = sameSet ? counters : null;
              polls = fresh;
              listedAt = Date.now();
            }

            const snapshot = JSON.stringify(polls);
            if (snapshot !== last) {
              last = snapshot;
              send(`event: polls\ndata: ${snapshot}\n\n`); // something changed: push it
            } else {
              send(": ping\n\n"); // nothing changed: keep the connection alive
            }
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
