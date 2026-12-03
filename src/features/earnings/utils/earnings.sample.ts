import type {
  EarningsDay,
  EarningsOverview,
  EventEarnings,
  PayoutDetail,
  PayoutLine,
  PayoutRow,
  TransactionRow,
} from "../types/earnings";

// Sample data for the organizer's Earnings screens, from the design boards OrgEarnings,
// OrgEarningsStates, OrgEarningsTransactions, OrgPayouts and OrgPayoutDetail (amounts are the
// design's numbers, written in dollars here and kept in cents). Replaced by the API in Phase 3.
// Nothing is random: the longer lists are generated from fixed patterns.

/** A moment written as the clock in India shows it: iso("2026-12-01", "14:18"). */
const iso = (day: string, time: string): string =>
  new Date(`${day}T${time}:00+05:30`).toISOString();

const dollars = (amount: number): number => Math.round(amount * 100);

const BANK = "HDFC Bank ••4821";

/** The sample "now": a few minutes after Stripe was asked for the balance. */
export const SAMPLE_NOW = new Date("2026-12-01T06:20:00.000Z");
/** Well after it, for the "numbers are a few minutes old" state. */
export const STALE_NOW = new Date("2026-12-01T06:50:00.000Z");

// ---- Payouts -----------------------------------------------------------------------------------

/** A sample payout always knows how many payments and refunds it carried (a live one does not yet). */
export type SamplePayout = PayoutRow & {
  paymentCount: number;
  refundCount: number;
};

function payout(
  id: string,
  sent: string,
  arrives: string | null,
  amount: number,
  status: PayoutRow["status"],
  paymentCount: number,
  refundCount = 0,
  failureMessage: string | null = null,
): SamplePayout {
  return {
    id,
    sentAt: iso(sent, "06:00"),
    arrivesAt: arrives ? iso(arrives, "09:00") : null,
    amountCents: dollars(amount),
    bankLabel: BANK,
    status,
    failureMessage,
    paymentCount,
    refundCount,
  };
}

/** The organizer's 13 payouts, newest first (page 1 has 10, page 2 has 3). */
export const samplePayouts: readonly SamplePayout[] = [
  payout(
    "po_U4Qwb8ygF3kLm",
    "2026-11-27",
    "2026-12-02",
    15492,
    "in_transit",
    15,
  ),
  payout("po_vEnk4vT7pQwXa", "2026-11-20", "2026-11-25", 18980, "paid", 22, 1),
  payout(
    "po_hy9qxeR2mNcZs",
    "2026-11-13",
    null,
    13488,
    "failed",
    18,
    0,
    "Account details could not be verified",
  ),
  payout("po_mQ4vC4Lk8dYfJ", "2026-11-06", "2026-11-11", 14993, "paid", 19),
  payout("po_k9YDjPa5WsTbG", "2026-10-30", "2026-11-04", 10791, "paid", 14),
  payout("po_zSMsWvH3uEeXn", "2026-10-23", "2026-10-28", 14189, "paid", 17, 1),
  payout("po_2tQGxZc9RbVmD", "2026-10-16", "2026-10-21", 10691, "paid", 13),
  payout("po_EtwJvS6nPyHqA", "2026-10-09", "2026-10-14", 9891, "paid", 12),
  payout("po_qyJ4cnW1xKdLs", "2026-10-02", "2026-10-07", 11890, "paid", 15),
  payout("po_SjkpMPb7ZtGeU", "2026-09-25", "2026-09-30", 8892, "paid", 11),
  payout("po_3uWx8LdQh2NvC", "2026-09-18", "2026-09-23", 9990, "paid", 12),
  payout("po_Bn7dQaTe4YsRk", "2026-09-11", "2026-09-16", 7491, "paid", 9),
  payout("po_Yc2eKmVp6JfXw", "2026-09-04", "2026-09-09", 6990, "paid", 8),
];

// ---- Transactions ------------------------------------------------------------------------------

const BUYERS = [
  "Shreya Ghosh",
  "Pooja Iyer",
  "Arjun Singh",
  "Gauri Kelkar",
  "Om Prakash",
  "Siddharth Jain",
  "Karan Patel",
  "Vikram Shah",
  "Yash Modi",
  "Rahul Sharma",
  "Aarti Bhatt",
  "Sanjay Rao",
] as const;

type Product = {
  itemKind: TransactionRow["itemKind"];
  title: string;
  eventTitle: string;
  price: number;
};

const PRODUCTS: readonly Product[] = [
  {
    itemKind: "event_ticket",
    title: "DevFest Gujarat 2027",
    eventTitle: "DevFest Gujarat 2027",
    price: 1500,
  },
  {
    itemKind: "event_ticket",
    title: "Surat Dev Meetup #14",
    eventTitle: "Surat Dev Meetup #14",
    price: 299,
  },
  {
    itemKind: "session_seat",
    title: "Hands-on: Type-safe APIs",
    eventTitle: "DevFest Gujarat 2027",
    price: 499,
  },
  {
    itemKind: "event_ticket",
    title: "Ahmedabad Web Summit 2026",
    eventTitle: "Ahmedabad Web Summit 2026",
    price: 799,
  },
  {
    itemKind: "event_ticket",
    title: "DevFest Gujarat 2027",
    eventTitle: "DevFest Gujarat 2027",
    price: 1500,
  },
  {
    itemKind: "session_seat",
    title: "Workshop: Edge Rendering",
    eventTitle: "DevFest Gujarat 2027",
    price: 499,
  },
  {
    itemKind: "event_ticket",
    title: "Ahmedabad Web Summit 2026",
    eventTitle: "Ahmedabad Web Summit 2026",
    price: 799,
  },
];

const HOUR = 60 * 60 * 1000;
const FIRST = new Date(iso("2026-12-01", "14:18")).getTime();
const REFUND_AT = new Set([15, 31, 47, 60]);

/** The payout a paid-out line belongs to, by its position in the list. */
function payoutIdOf(index: number): string {
  if (index < 43) return samplePayouts[0].id;
  if (index < 60) return samplePayouts[1].id;
  return samplePayouts[3].id;
}

/** 65 lines (61 payments, 4 refunds), newest first: 20 pending, 8 available, the rest paid out. */
export const sampleTransactions: readonly TransactionRow[] = Array.from(
  { length: 65 },
  (_, index): TransactionRow => {
    const product = PRODUCTS[index % PRODUCTS.length];
    const refund = REFUND_AT.has(index);
    const occurred = new Date(
      FIRST - index * 9 * HOUR - (index % 3) * 37 * 60_000,
    );
    const balance: TransactionRow["balance"] =
      index < 20 ? "pending" : index < 28 ? "available" : "paid_out";
    return {
      id: `txn-${String(index + 1).padStart(3, "0")}`,
      occurredAt: occurred.toISOString(),
      who: BUYERS[index % BUYERS.length],
      itemKind: product.itemKind,
      title: product.title,
      eventTitle: product.eventTitle,
      kind: refund ? "refund" : "payment",
      amountCents: dollars(refund ? -product.price : product.price),
      balance,
      availableOn:
        balance === "pending"
          ? new Date(occurred.getTime() + 3 * 24 * HOUR).toISOString()
          : null,
      payoutId: balance === "paid_out" ? payoutIdOf(index) : null,
    };
  },
);

// ---- One payout --------------------------------------------------------------------------------

/** The lines of the in-transit payout, as the OrgPayoutDetail board lists them (15, ₹15,492). */
const IN_TRANSIT_LINES: readonly [
  string,
  string,
  string,
  "event_ticket" | "session_seat",
  number,
][] = [
  [
    "2026-11-24 15:05",
    "Sanjay Rao",
    "Surat Dev Meetup #14",
    "event_ticket",
    299,
  ],
  [
    "2026-11-24 12:52",
    "Gauri Kelkar",
    "DevFest Gujarat 2027",
    "event_ticket",
    1500,
  ],
  [
    "2026-11-24 12:36",
    "Om Prakash",
    "Hands-on: Type-safe APIs",
    "session_seat",
    499,
  ],
  [
    "2026-11-23 16:41",
    "Siddharth Jain",
    "Workshop: Edge Rendering",
    "session_seat",
    499,
  ],
  [
    "2026-11-23 15:57",
    "Karan Patel",
    "DevFest Gujarat 2027",
    "event_ticket",
    1500,
  ],
  [
    "2026-11-22 18:51",
    "Vikram Shah",
    "DevFest Gujarat 2027",
    "event_ticket",
    1500,
  ],
  [
    "2026-11-21 21:44",
    "Yash Modi",
    "Ahmedabad Web Summit 2026",
    "event_ticket",
    799,
  ],
  [
    "2026-11-21 18:45",
    "Rahul Sharma",
    "Workshop: Edge Rendering",
    "session_seat",
    499,
  ],
  [
    "2026-11-21 15:36",
    "Aarti Bhatt",
    "DevFest Gujarat 2027",
    "event_ticket",
    1500,
  ],
  [
    "2026-11-20 13:58",
    "Karan Patel",
    "Ahmedabad Web Summit 2026",
    "event_ticket",
    799,
  ],
  [
    "2026-11-20 11:10",
    "Pooja Iyer",
    "DevFest Gujarat 2027",
    "event_ticket",
    1500,
  ],
  [
    "2026-11-19 19:24",
    "Arjun Singh",
    "DevFest Gujarat 2027",
    "event_ticket",
    1500,
  ],
  [
    "2026-11-19 10:02",
    "Shreya Ghosh",
    "DevFest Gujarat 2027",
    "event_ticket",
    1500,
  ],
  [
    "2026-11-18 17:47",
    "Divya Reddy",
    "Ahmedabad Web Summit 2026",
    "event_ticket",
    799,
  ],
  [
    "2026-11-18 09:15",
    "Manish Gupta",
    "Ahmedabad Web Summit 2026",
    "event_ticket",
    799,
  ],
];

function lineFor(
  index: number,
  when: string,
  who: string,
  title: string,
  itemKind: PayoutLine["itemKind"],
  amount: number,
): PayoutLine {
  const [day, time] = when.split(" ");
  return {
    id: `line-${index + 1}`,
    occurredAt: iso(day, time),
    who,
    itemKind,
    title,
    eventTitle: itemKind === "session_seat" ? "DevFest Gujarat 2027" : title,
    kind: amount < 0 ? "refund" : "payment",
    amountCents: dollars(amount),
  };
}

/**
 * The lines a payout carried. The in-transit one is the board's own list. For the others the lines
 * are generated so that they add up exactly to the payout: whole prices until the rest is smaller
 * than one price, then one last line for the rest. A payout that carried a refund lists it too.
 */
function linesOf(row: SamplePayout): PayoutLine[] {
  if (row.id === samplePayouts[0].id) {
    return IN_TRANSIT_LINES.map(([when, who, title, kind, amount], index) =>
      lineFor(index, when, who, title, kind, amount),
    );
  }
  const total = row.amountCents / 100;
  const sent = row.sentAt.slice(0, 10);
  const refunds = row.refundCount;
  const prices = [1500, 499, 799, 1500, 299, 499];
  const lines: PayoutLine[] = [];
  let sum = 0;
  let step = 0;
  while (lines.length < row.paymentCount - 1) {
    const price = prices[step % prices.length];
    step += 1;
    if (sum + price > total - (refunds ? 499 : 0) - 300) break;
    sum += price;
    const product = PRODUCTS[step % PRODUCTS.length];
    lines.push(
      lineFor(
        lines.length,
        `${sent} ${String(8 + (step % 12)).padStart(2, "0")}:15`,
        BUYERS[step % BUYERS.length],
        product.title,
        product.itemKind,
        price,
      ),
    );
  }
  for (let r = 0; r < refunds; r += 1) {
    lines.push(
      lineFor(
        lines.length,
        `${sent} 07:40`,
        BUYERS[(step + r) % BUYERS.length],
        "Workshop: Edge Rendering",
        "session_seat",
        -499,
      ),
    );
    sum -= 499;
  }
  // One last payment makes the lines add up to the payout, whatever the rest is.
  const rest = total - sum;
  lines.push(
    lineFor(
      lines.length,
      `${sent} 08:05`,
      "Divya Reddy",
      "Surat Dev Meetup #14",
      "event_ticket",
      rest,
    ),
  );
  return lines;
}

/** The payout detail for an id, or null when there is no such payout (the 404 state). */
export function samplePayoutDetail(
  id: string,
): (PayoutDetail & { lines: readonly PayoutLine[] }) | null {
  const row = samplePayouts.find((candidate) => candidate.id === id);
  if (!row) return null;
  return {
    payout: row,
    createdAt: row.sentAt,
    sentToBankAt: new Date(
      new Date(row.sentAt).getTime() + 5 * 60_000,
    ).toISOString(),
    lines: linesOf(row),
  };
}

// ---- Overview ----------------------------------------------------------------------------------

/** [day, payments, earned after refunds in dollars] for 2 Nov to 1 Dec, as OrgEarningsStates lists them. */
const DAYS: readonly [string, number, number][] = [
  ["2026-11-02", 1, 1500],
  ["2026-11-03", 2, 1298],
  ["2026-11-04", 2, 1799],
  ["2026-11-05", 2, 798],
  ["2026-11-06", 3, 2598],
  ["2026-11-07", 1, 499],
  ["2026-11-08", 3, 2598],
  ["2026-11-09", 2, 1799],
  ["2026-11-10", 4, 3397],
  ["2026-11-11", 2, 1799],
  ["2026-11-12", 2, 798],
  ["2026-11-13", 1, -1001],
  ["2026-11-14", 1, 499],
  ["2026-11-15", 1, 499],
  ["2026-11-16", 1, 799],
  ["2026-11-17", 2, 2299],
  ["2026-11-18", 2, 2299],
  ["2026-11-19", 2, 2099],
  ["2026-11-20", 2, 2299],
  ["2026-11-21", 3, 2798],
  ["2026-11-22", 1, 1500],
  ["2026-11-23", 2, 1999],
  ["2026-11-24", 3, 2298],
  ["2026-11-25", 2, 1298],
  ["2026-11-26", 2, 798],
  ["2026-11-27", 2, 3000],
  ["2026-11-28", 4, 4799],
  ["2026-11-29", 2, 1500],
  ["2026-11-30", 2, 3000],
  ["2026-12-01", 2, 1999],
];

export const sampleDays: readonly EarningsDay[] = DAYS.map(
  ([date, count, amount]) => ({ date, count, amountCents: dollars(amount) }),
);

export const sampleEventEarnings: readonly EventEarnings[] = [
  {
    id: "evt-devfest",
    title: "DevFest Gujarat 2027",
    tickets: 25,
    seats: 14,
    salesCents: dollars(44486),
    refundedCents: dollars(3200),
    netCents: dollars(41286),
  },
  {
    id: "evt-ahmedabad",
    title: "Ahmedabad Web Summit 2026",
    tickets: 12,
    seats: 0,
    salesCents: dollars(9588),
    refundedCents: 0,
    netCents: dollars(9588),
  },
  {
    id: "evt-surat",
    title: "Surat Dev Meetup #14",
    tickets: 10,
    seats: 0,
    salesCents: dollars(2990),
    refundedCents: dollars(200),
    netCents: dollars(2790),
  },
];

/** The normal case: weekly payouts on, money in all three places, one failed payout in the list. */
export const sampleOverview: EarningsOverview = {
  account: {
    state: "active",
    scheduleLabel: "Weekly on Fridays",
    bankLabel: BANK,
    disconnectedOn: null,
    firstPayoutFrom: null,
  },
  balance: {
    availableCents: dollars(8395),
    pendingCents: dollars(7999),
    inTransitCents: dollars(15492),
    nextPayoutAt: iso("2026-12-04", "06:00"),
    asOf: iso("2026-12-01", "11:42"),
    owedToPlatformCents: 0,
  },
  summary: {
    salesCents: dollars(57064),
    paymentCount: 61,
    refundedCents: dollars(3400),
    refundCount: 4,
    paidToBankCents: dollars(44764),
    payoutCount: 3,
  },
  days: sampleDays,
  events: sampleEventEarnings,
  recentPayouts: samplePayouts.slice(0, 4),
  failedPayout: null,
};

/** The situations OrgEarningsStates shows, as changes to the normal overview. */
export type OverviewScenario =
  | "normal"
  | "not_connected"
  | "restricted"
  | "disconnected"
  | "payout_failed"
  | "negative_balance"
  | "first_payout_held"
  | "no_sales"
  | "stale";

export function overviewFor(scenario: OverviewScenario): EarningsOverview {
  const base = sampleOverview;
  switch (scenario) {
    case "normal":
      return base;
    case "not_connected":
      return {
        ...base,
        account: { ...base.account, state: "not_connected" },
        balance: {
          ...base.balance,
          availableCents: 0,
          pendingCents: 0,
          inTransitCents: 0,
          nextPayoutAt: null,
        },
        summary: {
          salesCents: 0,
          paymentCount: 0,
          refundedCents: 0,
          refundCount: 0,
          paidToBankCents: 0,
          payoutCount: 0,
        },
        days: [],
        events: [],
        recentPayouts: [],
      };
    case "restricted":
      return {
        ...base,
        account: { ...base.account, state: "restricted" },
        balance: { ...base.balance, nextPayoutAt: null },
      };
    case "disconnected":
      return {
        ...base,
        account: {
          ...base.account,
          state: "disconnected",
          disconnectedOn: iso("2026-11-20", "10:00"),
        },
        balance: { ...base.balance, nextPayoutAt: null },
      };
    case "payout_failed":
      return {
        ...base,
        balance: { ...base.balance, availableCents: dollars(21883) },
        failedPayout: samplePayouts[2],
      };
    case "negative_balance":
      return {
        ...base,
        balance: {
          ...base.balance,
          availableCents: 0,
          pendingCents: dollars(7999),
          inTransitCents: 0,
          owedToPlatformCents: dollars(1500),
        },
      };
    case "first_payout_held":
      return {
        ...base,
        account: {
          ...base.account,
          firstPayoutFrom: iso("2026-12-08", "06:00"),
        },
        balance: {
          ...base.balance,
          availableCents: 0,
          inTransitCents: 0,
          nextPayoutAt: null,
        },
        recentPayouts: [],
      };
    case "no_sales":
      return {
        ...base,
        summary: {
          ...base.summary,
          salesCents: 0,
          paymentCount: 0,
          refundedCents: 0,
          refundCount: 0,
          paidToBankCents: 0,
          payoutCount: 0,
        },
        days: [],
        events: [],
      };
    case "stale":
      return {
        ...base,
        balance: { ...base.balance, asOf: iso("2026-12-01", "11:42") },
      };
  }
}
