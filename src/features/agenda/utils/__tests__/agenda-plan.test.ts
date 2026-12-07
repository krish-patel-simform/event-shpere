import {
  afternoon,
  allSessions,
  clashA,
  clashB,
  morning,
  session,
} from "../../__fixtures__/agenda";
import {
  addToOrder,
  bookedSeatBlocking,
  buildDayBlocks,
  clashGroups,
  exportableSessions,
  insertIntoOrder,
  overlaps,
  overlapsInAgenda,
  planStats,
  removeFromOrder,
  reorderGroup,
} from "../agenda-plan";

const ORDER = ["morning", "a", "b", "c"];

describe("overlaps", () => {
  it("is true when two sessions share time", () => {
    expect(overlaps(clashA, clashB)).toBe(true);
  });

  it("is false when one starts as the other ends", () => {
    expect(overlaps(session("x", "10:00", "11:00"), clashA)).toBe(false);
  });
});

describe("overlapsInAgenda", () => {
  it("lists what a session overlaps, never itself or a cancelled one", () => {
    const cancelled = session("z", "11:15", "11:45", { cancelled: true });
    expect(overlapsInAgenda(clashA, [clashA, clashB, cancelled])).toEqual([
      clashB,
    ]);
  });

  it("is empty for a cancelled session", () => {
    expect(overlapsInAgenda({ ...clashA, cancelled: true }, [clashB])).toEqual(
      [],
    );
  });
});

describe("bookedSeatBlocking", () => {
  it("finds the booked seat that overlaps the session", () => {
    const booked = session("hold", "11:15", "11:45", { seat: "booked" });
    expect(bookedSeatBlocking(clashA, [booked, afternoon])).toBe(booked);
  });

  it("ignores an overlapping session that holds no seat", () => {
    expect(bookedSeatBlocking(clashA, [clashB])).toBeUndefined();
  });
});

describe("clashGroups", () => {
  it("puts overlapping sessions in one group, first choice first", () => {
    const groups = clashGroups(allSessions, ["b", "a", "morning", "c"]);
    expect(groups.map((g) => g.map((s) => s.id))).toEqual([
      ["morning"],
      ["b", "a"],
      ["c"],
    ]);
  });

  it("treats a chain as one group (A overlaps B, B overlaps C)", () => {
    const chain = [
      session("1", "10:00", "11:00"),
      session("2", "10:30", "11:30"),
      session("3", "11:15", "12:00"),
    ];
    expect(clashGroups(chain, ["1", "2", "3"])).toHaveLength(1);
  });

  it("leaves cancelled sessions out", () => {
    const groups = clashGroups(
      [clashA, { ...clashB, cancelled: true }],
      ["a", "b"],
    );
    expect(groups).toEqual([[clashA]]);
  });
});

describe("buildDayBlocks", () => {
  it("lines up sessions, a clash group and the free time between them", () => {
    const blocks = buildDayBlocks(allSessions, ORDER);
    expect(blocks.map((b) => b.kind)).toEqual([
      "session",
      "gap",
      "clash",
      "gap",
      "session",
    ]);
  });

  it("measures free time from the end of the first choice of a clash", () => {
    const blocks = buildDayBlocks(allSessions, ORDER);
    const gap = blocks[3];
    expect(gap).toMatchObject({
      kind: "gap",
      startsAt: clashA.endsAt,
      minutes: 120,
    });
  });

  it("shows no gap for a break shorter than 15 minutes", () => {
    const blocks = buildDayBlocks(
      [morning, session("next", "10:10", "11:00")],
      ["morning", "next"],
    );
    expect(blocks.map((b) => b.kind)).toEqual(["session", "session"]);
  });

  it("keeps a cancelled session in place without a clash or a gap", () => {
    const cancelled = { ...clashA, cancelled: true };
    const blocks = buildDayBlocks([morning, cancelled], ["morning", "a"]);
    expect(blocks.map((b) => b.kind)).toEqual(["session", "session"]);
  });
});

describe("planStats", () => {
  it("counts a backup as planned but not its time or seat", () => {
    const sessions = [
      session("a", "11:00", "12:00", { seat: "booked" }),
      session("b", "11:30", "12:30", { seat: "open" }),
      session("c", "14:00", "15:00", { seat: "open" }),
    ];
    expect(planStats(sessions, ["a", "b", "c"])).toEqual({
      planned: 3,
      plannedMinutes: 120,
      seatsBooked: 1,
      seatsToBook: 1,
      clashes: 1,
    });
  });

  it("does not count a cancelled session", () => {
    expect(planStats([{ ...clashA, cancelled: true }], ["a"]).planned).toBe(0);
  });
});

describe("exportableSessions", () => {
  it("keeps first choices only, in time order", () => {
    expect(
      exportableSessions(allSessions, ["c", "b", "a", "morning"]).map(
        (s) => s.id,
      ),
    ).toEqual(["morning", "b", "c"]);
  });
});

describe("agenda order", () => {
  it("adds at the end once, and removes", () => {
    expect(addToOrder(["a"], "b")).toEqual(["a", "b"]);
    expect(addToOrder(["a"], "a")).toEqual(["a"]);
    expect(removeFromOrder(["a", "b"], "a")).toEqual(["b"]);
  });

  it("puts a removed session back where it was (Undo)", () => {
    expect(insertIntoOrder(["a", "c"], "b", 1)).toEqual(["a", "b", "c"]);
    expect(insertIntoOrder(["a"], "b", 9)).toEqual(["a", "b"]);
    expect(insertIntoOrder(["a", "b"], "b", 0)).toEqual(["a", "b"]);
  });

  it("re-ranks a clash in the places it already had", () => {
    // Day order: morning, a, c, b. The clash a/b is re-ranked: b first.
    expect(reorderGroup(["morning", "a", "c", "b"], ["b", "a"])).toEqual([
      "morning",
      "b",
      "c",
      "a",
    ]);
  });
});
