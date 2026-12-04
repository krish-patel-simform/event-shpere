import { eventSessionHref } from "../../sessions/routes";
import { POLL_ROUTES, sessionPollsHref } from "../routes";

// The polls feature writes the two session page paths itself (the sessions feature uses polls, so
// it cannot import from it the other way). This keeps the copies honest: if a session page moves,
// this test fails until the polls feature follows.

describe("sessionPollsHref", () => {
  it("opens a session on its Polls tab through its event, at the sessions feature's own address", () => {
    expect(sessionPollsHref("evt-1", "ses-1")).toBe(
      `${eventSessionHref("evt-1", "ses-1")}?tab=polls`,
    );
  });
});

describe("POLL_ROUTES", () => {
  it("names an overview page for the organizer and the admin, plus the attendee's list", () => {
    expect(POLL_ROUTES).toEqual({
      organizer: "/organizer/polls",
      admin: "/admin/polls",
      attendee: "/live-polls",
    });
  });
});
