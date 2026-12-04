import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { created, ok, parseBody, parseInput, route } from "@/src/core/http";
import {
  castVoteBodySchema,
  pollDtoSchema,
  pollParams,
} from "@/src/features/polls";
import { pollService } from "@/src/features/polls/server";

// Votes in an open poll. The caller needs POLL_VOTE and a registration for the event. One answer
// per person: a second vote is a 409 ALREADY_VOTED (take the first back to change it).
export const POST = route<{ pollId: string }>(
  { permission: [PERMISSION.POLL_VOTE], rateLimit: "user-write" },
  async ({ req, params, currentUser }) => {
    const { pollId } = parseInput(pollParams, await params);
    const body = await parseBody(req, castVoteBodySchema);
    const poll = await pollService.castVote(pollId, body, currentUser);
    return created(pollDtoSchema.parse(poll));
  },
);

// Takes the caller's vote back, only while the poll is open. Answers with the poll as it is now.
export const DELETE = route<{ pollId: string }>(
  { permission: [PERMISSION.POLL_VOTE], rateLimit: "user-write" },
  async ({ params, currentUser }) => {
    const { pollId } = parseInput(pollParams, await params);
    const poll = await pollService.removeVote(pollId, currentUser);
    return ok(pollDtoSchema.parse(poll));
  },
);
