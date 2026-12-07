import { ok, parseInput, route } from "@/src/core/http";
import { pollDtoSchema, pollParams } from "@/src/features/polls";
import { pollService } from "@/src/features/polls/server";

// Closes an open poll. Final: nobody can vote or take a vote back afterwards.
export const POST = route<{ pollId: string }>(
  { auth: "signed-in", rateLimit: "user-write" },
  async ({ params, currentUser }) => {
    const { pollId } = parseInput(pollParams, await params);
    const poll = await pollService.closePoll(pollId, currentUser);
    return ok(pollDtoSchema.parse(poll));
  },
);
