import { ok, parseInput, parseOptionalBody, route } from "@/src/core/http";
import {
  openPollBodySchema,
  pollDtoSchema,
  pollParams,
} from "@/src/features/polls";
import { pollService } from "@/src/features/polls/server";

// Opens a draft poll so attendees can vote. A session may have several open polls. The body is
// optional: `{ closesInMinutes }` makes the poll close by itself that long after it opens (counted
// on the server clock), or `{ closedAt }` (an ISO time after now, else 400) at that exact time;
// without either the poll stays open until someone closes it.
export const POST = route<{ pollId: string }>(
  { auth: "signed-in", rateLimit: "user-write" },
  async ({ req, params, currentUser }) => {
    const { pollId } = parseInput(pollParams, await params);
    const body = await parseOptionalBody(req, openPollBodySchema);
    const poll = await pollService.openPoll(pollId, body, currentUser);
    return ok(pollDtoSchema.parse(poll));
  },
);
