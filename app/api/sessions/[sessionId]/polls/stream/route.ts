import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { parseInput, route } from "@/src/core/http";
import { sessionPollsParams } from "@/src/features/polls";
import { pollService } from "@/src/features/polls/server";

// The platform may cut a function after this many seconds. The stream ends itself a little
// earlier (STREAM_MAX_MS) and the browser reconnects on its own.
export const maxDuration = 60;

const STREAM_MAX_MS = 55_000;
const CHECK_EVERY_MS = 3000;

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
    const stream = new ReadableStream({
      async start(controller) {
        const send = (text: string) => controller.enqueue(encoder.encode(text));

        send("retry: 3000\n\n"); // how long the browser waits before it reconnects
        let last = "";
        const startedAt = Date.now();

        while (!req.signal.aborted && Date.now() - startedAt < STREAM_MAX_MS) {
          const polls = await pollService.listPolls(sessionId, currentUser);
          const snapshot = JSON.stringify(polls); // one line: a raw newline would end the message

          if (snapshot !== last) {
            last = snapshot;
            send(`event: polls\ndata: ${snapshot}\n\n`); // something changed: push it
          } else {
            send(": ping\n\n"); // nothing changed: keep the connection alive
          }
          await new Promise((resolve) => setTimeout(resolve, CHECK_EVERY_MS));
        }
        controller.close();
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
