import type { PollDto } from "../schemas/poll.schemas";

/** Where one poll stands for this person: still to answer, answered, or closed without an answer. */
export type PollVoteState = "to-vote" | "voted" | "missed";

/** Where a poll stands for this person. A draft never reaches an attendee, so it has no state. */
export function pollVoteState(
  poll: Pick<PollDto, "myVote" | "status">,
): PollVoteState {
  if (poll.myVote.length > 0) return "voted";
  return poll.status === "open" ? "to-vote" : "missed";
}
