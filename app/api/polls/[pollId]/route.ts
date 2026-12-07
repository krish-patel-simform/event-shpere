import { PERMISSION } from "@/src/core/auth/permission-catalog";
import {
  noContent,
  ok,
  parseBody,
  parseInput,
  route,
  PER_USER_HEADERS,
} from "@/src/core/http";
import {
  pollDetailDtoSchema,
  pollDtoSchema,
  pollParams,
  updatePollBodySchema,
} from "@/src/features/polls";
import { pollService } from "@/src/features/polls/server";

// One poll, with its results when the caller may see them and their own vote, plus the event and
// the session around it (names, times, hall, speakers, head count) for the poll's own page.
export const GET = route<{ pollId: string }>(
  { permission: [PERMISSION.POLL_VIEW], rateLimit: "user-read" },
  async ({ params, currentUser }) => {
    const { pollId } = parseInput(pollParams, await params);
    const poll = await pollService.getPoll(pollId, currentUser);
    return ok(pollDetailDtoSchema.parse(poll), { headers: PER_USER_HEADERS });
  },
);

// Edits a poll: a draft in full, an open poll only its `showResults`. The permission depends on
// the role, so the service checks it together with ownership of the session.
export const PATCH = route<{ pollId: string }>(
  { auth: "signed-in", rateLimit: "user-write" },
  async ({ req, params, currentUser }) => {
    const { pollId } = parseInput(pollParams, await params);
    const body = await parseBody(req, updatePollBodySchema);
    const poll = await pollService.updatePoll(pollId, body, currentUser);
    return ok(pollDtoSchema.parse(poll));
  },
);

// Deletes a draft. An open or closed poll keeps its votes and answers 409.
export const DELETE = route<{ pollId: string }>(
  { auth: "signed-in", rateLimit: "user-write" },
  async ({ params, currentUser }) => {
    const { pollId } = parseInput(pollParams, await params);
    await pollService.deletePoll(pollId, currentUser);
    return noContent();
  },
);
