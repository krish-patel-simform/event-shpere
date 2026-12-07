import { ok, parseInput, route } from "@/src/core/http";
import { pollDtoSchema, pollParams } from "@/src/features/polls";
import { pollService } from "@/src/features/polls/server";

// Opens a draft poll so attendees can vote. A session has one open poll at a time (409 otherwise).
export const POST = route<{ pollId: string }>(
  { auth: "signed-in", rateLimit: "user-write" },
  async ({ params, currentUser }) => {
    const { pollId } = parseInput(pollParams, await params);
    const poll = await pollService.openPoll(pollId, currentUser);
    return ok(pollDtoSchema.parse(poll));
  },
);
