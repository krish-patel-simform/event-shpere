import { sampleSessionPolls } from "../../__fixtures__/session-polls";
import {
  clockOf,
  countByStatus,
  editScope,
  filterPolls,
  mostPicked,
  participation,
  pollTimeline,
} from "../session-polls";

const polls = sampleSessionPolls("ses-1");
const open = polls.find((poll) => poll.id === "sp-rendering")!;
const draft = polls.find((poll) => poll.id === "sp-codebase")!;
const closed = polls.find((poll) => poll.id === "sp-approuter")!;

describe("filters and counts", () => {
  it("counts every status", () => {
    expect(countByStatus(polls)).toEqual({
      all: 5,
      open: 1,
      draft: 2,
      closed: 2,
    });
  });

  it("lists the open poll first, then drafts, then closed polls", () => {
    expect(filterPolls(polls, "all").map((poll) => poll.status)).toEqual([
      "open",
      "draft",
      "draft",
      "closed",
      "closed",
    ]);
  });

  it("keeps only the chosen status", () => {
    expect(filterPolls(polls, "draft").map((poll) => poll.id)).toEqual([
      "sp-caching",
      "sp-codebase",
    ]);
  });

  it("lists every open poll first when a session has several", () => {
    const second = {
      ...open,
      id: "sp-second",
      createdAt: "2026-12-03T06:00:00.000Z",
    };

    expect(
      filterPolls([closed, second, draft, open], "open").map((poll) => poll.id),
    ).toEqual(["sp-second", "sp-rendering"]);
    expect(countByStatus([open, second, draft]).open).toBe(2);
  });
});

describe("numbers", () => {
  it("says what share of the room voted, and nothing when the room size is unknown", () => {
    expect(participation(186, 231)).toBe(81);
    expect(participation(300, 231)).toBe(100);
    expect(participation(10, undefined)).toBeNull();
    expect(participation(10, 0)).toBeNull();
  });

  it("finds the most picked option, and none for a poll without votes", () => {
    expect(mostPicked(closed)).toEqual({
      label: "Yes, in production",
      percent: 59,
      votes: 121,
    });
    expect(mostPicked(draft)).toBeNull();
  });

  it("writes the clock in the zone of the event", () => {
    expect(clockOf("2026-12-04T04:42:00.000Z", "Asia/Kolkata")).toBe("10:12");
    expect(clockOf("2026-12-04T04:42:00.000Z", "UTC")).toBe("04:42");
  });

  it("describes when a poll was opened and closed", () => {
    expect(pollTimeline(draft, "UTC")).toBe("Not opened yet");
    expect(pollTimeline(open, "UTC")).toBe("Opened 04:42");
    expect(pollTimeline(closed, "UTC")).toBe("Opened 04:33 · closed 04:37");
  });

  it("says 'closes' for an open poll with a planned closing time, 'closed' once it is closed", () => {
    const planned = { ...open, closedAt: "2026-12-04T05:00:00.000Z" };

    expect(pollTimeline(planned, "UTC")).toBe("Opened 04:42 · closes 05:00");
    expect(pollTimeline({ ...planned, status: "closed" }, "UTC")).toBe(
      "Opened 04:42 · closed 05:00",
    );
  });
});

describe("editScope", () => {
  it("lets a draft change fully, an open poll only show-results, a closed poll nothing", () => {
    expect(editScope(draft)).toBe("all");
    expect(editScope(open)).toBe("show-results");
    expect(editScope(closed)).toBe("none");
  });
});
