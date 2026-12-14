import { eventSessionHref, sessionHref } from "../../sessions/routes";
import {
  overviewSessionHref,
  POLL_ROUTES,
  sessionPollsHref,
  speakerSessionPollsHref,
} from "../routes";

// The polls feature writes the session page paths itself (the sessions feature uses polls, so it
// cannot import from it the other way). This keeps the copies honest: if a session page moves,
// this test fails until the polls feature follows.

describe("sessionPollsHref", () => {
  it("opens a session on its Polls tab through its event, at the sessions feature's own address", () => {
    expect(sessionPollsHref("evt-1", "ses-1")).toBe(
      `${eventSessionHref("evt-1", "ses-1")}?tab=polls`,
    );
  });
});

describe("speakerSessionPollsHref", () => {
  it("opens the speaker's own session page on its Polls tab, at the sessions feature's own address", () => {
    expect(speakerSessionPollsHref("ses-1")).toBe(
      `${sessionHref("ses-1")}?tab=polls`,
    );
  });
});

describe("overviewSessionHref", () => {
  it("leads an organizer and an admin through the event, and a speaker to their own session page", () => {
    expect(overviewSessionHref("organizer", "evt-1", "ses-1")).toBe(
      sessionPollsHref("evt-1", "ses-1"),
    );
    expect(overviewSessionHref("admin", "evt-1", "ses-1")).toBe(
      sessionPollsHref("evt-1", "ses-1"),
    );
    expect(overviewSessionHref("speaker", "evt-1", "ses-1")).toBe(
      speakerSessionPollsHref("ses-1"),
    );
  });
});

describe("POLL_ROUTES", () => {
  it("names an overview page for the organizer, the admin and the speaker, plus the attendee's list", () => {
    expect(POLL_ROUTES).toEqual({
      organizer: "/organizer/polls",
      admin: "/admin/polls",
      speaker: "/speaker/polls",
      attendee: "/live-polls",
    });
  });
});
