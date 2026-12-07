import { pollVoteState } from "../live-polls";

describe("pollVoteState", () => {
  it("says to-vote for an open poll without a vote", () => {
    expect(pollVoteState({ status: "open", myVote: [] })).toBe("to-vote");
  });

  it("says voted as soon as there is a vote, open or closed", () => {
    expect(pollVoteState({ status: "open", myVote: ["a"] })).toBe("voted");
    expect(pollVoteState({ status: "closed", myVote: ["a"] })).toBe("voted");
  });

  it("says missed for a poll that closed without a vote", () => {
    expect(pollVoteState({ status: "closed", myVote: [] })).toBe("missed");
  });
});
