import { PERMISSION } from "@/src/core/auth/permission-catalog";
import {
  created,
  ok,
  parseBody,
  parseInput,
  route,
  PER_USER_HEADERS,
} from "@/src/core/http";
import {
  createPollBodySchema,
  pollDtoSchema,
  pollListResponseSchema,
  sessionPollsParams,
} from "@/src/features/polls";
import { pollService } from "@/src/features/polls/server";

// Lists the polls of a session. POLL_VIEW is checked by the wrapper; the service lets in only
// people with a booked seat in the session (and the session's managers) and hides drafts from attendees.
export const GET = route<{ sessionId: string }>(
  { permission: [PERMISSION.POLL_VIEW], rateLimit: "user-read" },
  async ({ params, currentUser }) => {
    const { sessionId } = parseInput(sessionPollsParams, await params);
    const polls = await pollService.listPolls(sessionId, currentUser);
    return ok(pollListResponseSchema.parse(polls), {
      headers: PER_USER_HEADERS,
    });
  },
);

// Creates a draft poll with its options. Which permission applies depends on the role (speaker:
// POLL_CREATE_ASSIGNED, organizer: POLL_CREATE_EVENT, admin: POLL_CREATE_ALL), so the wrapper only
// needs a signed-in user and the service checks permission AND ownership of the session.
export const POST = route<{ sessionId: string }>(
  { auth: "signed-in", rateLimit: "user-write" },
  async ({ req, params, currentUser }) => {
    const { sessionId } = parseInput(sessionPollsParams, await params);
    const body = await parseBody(req, createPollBodySchema);
    const poll = await pollService.createPoll(sessionId, body, currentUser);
    return created(pollDtoSchema.parse(poll));
  },
);
