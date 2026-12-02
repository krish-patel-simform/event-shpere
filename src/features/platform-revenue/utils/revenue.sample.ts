import type {
  OrganizerRevenue,
  PlatformBalances,
  PlatformPayout,
  RevenueDay,
  RevenueOverview,
  RevenueTransaction,
} from "../types/revenue";

// Sample data for the admin's Platform revenue screens, from the design boards AdminRevenue,
// AdminRevenueStates, AdminRevenueTransactions, AdminPlatformPayouts and AdminMoneyFlow (amounts
// are the design's numbers, written in dollars here and kept in cents). Replaced by the API in
// Phase 3. Nothing is random. The 133 lines are generated from fixed patterns, and EVERY figure of
// the overview (fees, Stripe's cost, volume, top organizers, the per-day chart) is added up from
// those lines, so the screens always agree with each other.

const iso = (day: string, time: string): string =>
  new Date(`${day}T${time}:00+05:30`).toISOString();

const dollars = (amount: number): number => Math.round(amount * 100);

const HOUR = 60 * 60 * 1000;

/** The platform fee on every payment (a ticket and a seat alike). */
export const SAMPLE_FEE_CENTS = dollars(50);
/** Stripe's processing cost, as a share of what was charged (the design's ₹36.58 on ₹1,550). */
const STRIPE_RATE = 0.0236;

export const SAMPLE_NOW = new Date("2026-12-01T06:20:00.000Z");
export const STALE_NOW = new Date("2026-12-01T06:50:00.000Z");

const PLATFORM_BANK = "ICICI Bank ••0912";

// ---- Organizers and what they sell ----------------------------------------------------------------

type Product = {
  itemKind: RevenueTransaction["itemKind"];
  title: string;
  eventTitle: string;
  price: number;
};

type Org = {
  id: string;
  name: string;
  owner: string;
  payments: number;
  products: readonly Product[];
};

const ticket = (title: string, price: number): Product => ({
  itemKind: "event_ticket",
  title,
  eventTitle: title,
  price,
});

const ORGS: readonly Org[] = [
  {
    id: "org-gujarat",
    name: "Gujarat Tech Community",
    owner: "Kavya Menon",
    payments: 61,
    products: [ticket("DevFest Gujarat 2027", 1500)],
  },
  {
    id: "org-orbit",
    name: "Orbit Community",
    owner: "Imran Qureshi",
    payments: 20,
    products: [
      ticket("Orbit Product Conf 2026", 1200),
      ticket("Orbit Lightning Talks", 299),
      ticket("Orbit Product Conf 2026", 1200),
    ],
  },
  {
    id: "org-cloud",
    name: "Cloud Native Community",
    owner: "Leena Pillai",
    payments: 16,
    products: [
      ticket("Cloud Native Day Bengaluru", 999),
      {
        itemKind: "session_seat",
        title: "Rust for Backend Engineers",
        eventTitle: "Cloud Native Day Bengaluru",
        price: 499,
      },
    ],
  },
  {
    id: "org-pune",
    name: "Pune Design Collective",
    owner: "Fatima Sheikh",
    payments: 11,
    products: [ticket("Pune Design Night", 850)],
  },
  {
    id: "org-chennai",
    name: "Chennai Data Guild",
    owner: "Rohan Gupta",
    payments: 11,
    products: [ticket("SQL Workshop Weekend", 599)],
  },
  {
    id: "org-hyderabad",
    name: "Hyderabad Product Club",
    owner: "Ananya Rao",
    payments: 9,
    products: [ticket("Hyderabad Product Day", 699)],
  },
];

const BUYERS = [
  "Arjun Singh",
  "Aditya Joshi",
  "Ishita Desai",
  "Divya Reddy",
  "Manish Gupta",
  "Mitali Dave",
  "Priya Menon",
  "Amit Verma",
  "Neha Kulkarni",
  "Rohit Jain",
  "Sneha Pillai",
  "Vivek Nair",
] as const;

/** Which organizer sells payment number n: a smooth weighted round-robin, so the mix is even. */
function paymentOrder(): number[] {
  const weights = ORGS.map((org) => org.payments);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const current = weights.map(() => 0);
  const order: number[] = [];
  for (let step = 0; step < total; step += 1) {
    weights.forEach((weight, index) => {
      current[index] += weight;
    });
    const pick = current.indexOf(Math.max(...current));
    current[pick] -= total;
    order.push(pick);
  }
  return order;
}

/** Where the 5 refunds sit in the list (index) and whose they are: 3 Gujarat, 1 Orbit, 1 Cloud Native. */
const REFUNDS: Readonly<Record<number, number>> = {
  12: 2,
  30: 0,
  52: 1,
  80: 0,
  110: 0,
};

// ---- Platform payouts ----------------------------------------------------------------------------

function payout(
  id: string,
  sent: string,
  arrives: string | null,
  lineCount: number,
  amount: number,
  status: PlatformPayout["status"],
): PlatformPayout {
  return {
    id,
    sentAt: iso(sent, "06:00"),
    arrivesAt: arrives ? iso(arrives, "09:00") : null,
    lineCount,
    amountCents: dollars(amount),
    bankLabel: PLATFORM_BANK,
    status,
  };
}

/** The payouts to the platform bank, newest first. */
export const sampleRevenuePayouts: readonly PlatformPayout[] = [
  payout(
    "po_XJUvyJq3mTcWe",
    "2026-11-30",
    "2026-12-02",
    36,
    1053.52,
    "in_transit",
  ),
  payout("po_nQaKtSb8LdYhR", "2026-11-23", "2026-11-25", 24, 610.6, "paid"),
  payout("po_QWFr7RxZ2pVnM", "2026-11-16", "2026-11-18", 34, 855.26, "paid"),
  payout("po_cun3SeKd6HfAy", "2026-11-09", "2026-11-11", 22, 642.38, "paid"),
];

// ---- The 133 lines -------------------------------------------------------------------------------

const FIRST = new Date(iso("2026-11-30", "23:19")).getTime();

function payoutIdOf(index: number): string {
  if (index < 84) return sampleRevenuePayouts[0].id;
  if (index < 108) return sampleRevenuePayouts[1].id;
  return sampleRevenuePayouts[2].id;
}

function buildTransactions(): RevenueTransaction[] {
  const order = paymentOrder();
  const used = ORGS.map(() => 0);
  let nextPayment = 0;

  return Array.from({ length: 133 }, (_, index): RevenueTransaction => {
    const refundOf = REFUNDS[index];
    const refund = refundOf !== undefined;
    const orgIndex = refund ? refundOf : order[nextPayment++];
    const org = ORGS[orgIndex];
    const product = org.products[used[orgIndex] % org.products.length];
    used[orgIndex] += 1;

    const price = dollars(product.price);
    const charged = price + SAMPLE_FEE_CENTS;
    const cost = Math.round(charged * STRIPE_RATE);
    const occurred = new Date(
      FIRST - index * 5.4 * HOUR - (index % 4) * 7 * 60_000,
    );
    const paidOut: RevenueTransaction["paidOut"] =
      index < 40 ? "pending" : index < 48 ? "available" : "paid_out";

    return {
      id: `rev-${String(index + 1).padStart(3, "0")}`,
      occurredAt: occurred.toISOString(),
      buyer: BUYERS[index % BUYERS.length],
      itemKind: product.itemKind,
      title: product.title,
      eventTitle: product.eventTitle,
      organizerId: org.id,
      organizerName: org.name,
      kind: refund ? "refund" : "payment",
      chargedCents: refund ? -charged : charged,
      organizerCents: refund ? -price : price,
      feeCents: refund ? -SAMPLE_FEE_CENTS : SAMPLE_FEE_CENTS,
      stripeCostCents: refund ? null : -cost,
      netCents: refund ? -SAMPLE_FEE_CENTS : SAMPLE_FEE_CENTS - cost,
      paidOut,
      availableOn:
        paidOut === "pending"
          ? new Date(occurred.getTime() + 3 * 24 * HOUR).toISOString()
          : null,
      payoutId: paidOut === "paid_out" ? payoutIdOf(index) : null,
    };
  });
}

/** 133 lines (128 payments and 5 refunds), newest first. */
export const sampleRevenueTransactions: readonly RevenueTransaction[] =
  buildTransactions();

// ---- Everything on the overview is added up from those lines -------------------------------------

/** The India calendar day of a moment, "2026-11-10". */
function dayKeyOf(isoTime: string): string {
  return new Date(new Date(isoTime).getTime() + 5.5 * HOUR)
    .toISOString()
    .slice(0, 10);
}

function buildDays(rows: readonly RevenueTransaction[]): RevenueDay[] {
  const days: RevenueDay[] = Array.from({ length: 30 }, (_, day) => ({
    date: `2026-11-${String(day + 1).padStart(2, "0")}`,
    count: 0,
    feesCents: 0,
  }));
  for (const row of rows) {
    if (row.kind !== "payment") continue;
    const day = days.find(
      (candidate) => candidate.date === dayKeyOf(row.occurredAt),
    );
    if (day) {
      day.count += 1;
      day.feesCents += row.feeCents;
    }
  }
  return days;
}

function buildTopOrganizers(
  rows: readonly RevenueTransaction[],
): OrganizerRevenue[] {
  return ORGS.map((org) => {
    const mine = rows.filter((row) => row.organizerId === org.id);
    const payments = mine.filter((row) => row.kind === "payment");
    const refunds = mine.filter((row) => row.kind === "refund");
    const feesCents = (payments.length - refunds.length) * SAMPLE_FEE_CENTS;
    const costCents = payments.reduce(
      (sum, row) => sum - (row.stripeCostCents ?? 0),
      0,
    );
    return {
      id: org.id,
      name: org.name,
      owner: org.owner,
      payments: payments.length,
      volumeCents: payments.reduce((sum, row) => sum + row.chargedCents, 0),
      refunds: refunds.length,
      feesCents,
      netCents: feesCents - costCents,
    };
  }).sort((a, b) => b.feesCents - a.feesCents);
}

const PAYMENTS = sampleRevenueTransactions.filter(
  (row) => row.kind === "payment",
);
const REFUND_LINES = sampleRevenueTransactions.filter(
  (row) => row.kind === "refund",
);
const STRIPE_COST = PAYMENTS.reduce(
  (sum, row) => sum - (row.stripeCostCents ?? 0),
  0,
);
const FEES_COLLECTED = PAYMENTS.length * SAMPLE_FEE_CENTS;
const FEES_RETURNED = REFUND_LINES.length * SAMPLE_FEE_CENTS;

export const sampleBalances: PlatformBalances = {
  availableCents: dollars(32.02),
  availableGoesOutAt: iso("2026-12-07", "06:00"),
  pendingCents: dollars(319.28),
  inTransitCents: dollars(1053.52),
  inTransitArrivesAt: iso("2026-12-02", "09:00"),
};

/** The normal case: November, one fee throughout, our records match Stripe's. */
export const sampleRevenueOverview: RevenueOverview = {
  rangeLabel: "1 – 30 Nov 2026",
  fee: {
    currentCents: SAMPLE_FEE_CENTS,
    scheduled: { cents: dollars(60), from: iso("2027-01-01", "00:00") },
  },
  breakdown: {
    paymentCount: PAYMENTS.length,
    feePerPaymentCents: SAMPLE_FEE_CENTS,
    feesCollectedCents: FEES_COLLECTED,
    refundCount: REFUND_LINES.length,
    feesReturnedCents: FEES_RETURNED,
    stripeCostCents: STRIPE_COST,
    netCents: FEES_COLLECTED - FEES_RETURNED - STRIPE_COST,
  },
  feeChange: null,
  volumeCents: PAYMENTS.reduce((sum, row) => sum + row.chargedCents, 0),
  stripe: {
    available: true,
    balance: {
      availableCents: sampleBalances.availableCents,
      pendingCents: sampleBalances.pendingCents,
    },
    inTransit: {
      amountCents: sampleBalances.inTransitCents,
      arrivesAt: sampleBalances.inTransitArrivesAt,
    },
    asOf: iso("2026-12-01", "11:42"),
  },
  days: buildDays(sampleRevenueTransactions),
  groupBy: "day",
  topOrganizers: buildTopOrganizers(sampleRevenueTransactions),
  reconciliation: {
    status: "match",
    paymentsOurs: PAYMENTS.length,
    paymentsStripe: PAYMENTS.length,
    feesOursCents: FEES_COLLECTED,
    feesStripeCents: FEES_COLLECTED,
    feesReturnedOursCents: FEES_RETURNED,
    feesReturnedStripeCents: FEES_RETURNED,
    checkedAt: iso("2026-12-01", "06:00"),
  },
  failedPayout: null,
  transactionCount: sampleRevenueTransactions.length,
  payoutCount: sampleRevenuePayouts.length,
};

/** The situations AdminRevenueStates shows, as changes to the normal overview. */
export type RevenueScenario =
  | "normal"
  | "no_payments"
  | "zero_fee"
  | "net_negative"
  | "stripe_unavailable"
  | "mismatch"
  | "balance_negative"
  | "stale"
  | "fee_change"
  | "payout_failed";

export function revenueFor(scenario: RevenueScenario): RevenueOverview {
  const base = sampleRevenueOverview;
  const empty = {
    paymentCount: 0,
    feePerPaymentCents: SAMPLE_FEE_CENTS,
    feesCollectedCents: 0,
    refundCount: 0,
    feesReturnedCents: 0,
    stripeCostCents: 0,
    netCents: 0,
  };
  switch (scenario) {
    case "normal":
    case "stale":
      return base;
    case "no_payments":
      return {
        ...base,
        breakdown: empty,
        volumeCents: 0,
        days: base.days.map((day) => ({ ...day, count: 0, feesCents: 0 })),
        topOrganizers: [],
        transactionCount: 0,
        reconciliation: {
          ...base.reconciliation,
          paymentsOurs: 0,
          paymentsStripe: 0,
          feesOursCents: 0,
          feesStripeCents: 0,
          feesReturnedOursCents: 0,
          feesReturnedStripeCents: 0,
        },
      };
    case "zero_fee":
      return {
        ...base,
        rangeLabel: "1 – 30 Jun 2026",
        fee: { currentCents: 0, scheduled: null },
        breakdown: {
          ...empty,
          paymentCount: 12,
          feePerPaymentCents: 0,
          stripeCostCents: dollars(412.38),
          netCents: -dollars(412.38),
        },
      };
    case "net_negative":
      return {
        ...base,
        rangeLabel: "1 – 3 Dec 2026",
        breakdown: {
          paymentCount: 3,
          feePerPaymentCents: SAMPLE_FEE_CENTS,
          feesCollectedCents: dollars(150),
          refundCount: 3,
          feesReturnedCents: dollars(150),
          stripeCostCents: dollars(62.4),
          netCents: -dollars(62.4),
        },
      };
    case "stripe_unavailable":
      return {
        ...base,
        stripe: {
          ...base.stripe,
          available: false,
          balance: null,
          inTransit: null,
        },
      };
    case "mismatch":
      return {
        ...base,
        reconciliation: {
          ...base.reconciliation,
          status: "mismatch",
          paymentsStripe: base.reconciliation.paymentsOurs - 1,
          feesStripeCents: base.reconciliation.feesOursCents - SAMPLE_FEE_CENTS,
        },
      };
    case "balance_negative":
      return {
        ...base,
        stripe: {
          ...base.stripe,
          balance: {
            availableCents: -dollars(118.4),
            pendingCents: dollars(212),
          },
        },
      };
    case "fee_change":
      return {
        ...base,
        rangeLabel: "1 Dec 2026 – 31 Jan 2027",
        fee: {
          currentCents: SAMPLE_FEE_CENTS,
          scheduled: { cents: dollars(60), from: iso("2027-01-01", "00:00") },
        },
        feeChange: [
          { label: "Dec 2026", count: 96, feeCents: SAMPLE_FEE_CENTS },
          { label: "Jan 2027", count: 40, feeCents: dollars(60) },
        ],
        breakdown: {
          ...base.breakdown,
          paymentCount: 136,
          feesCollectedCents: dollars(7200),
          netCents:
            dollars(7200) -
            base.breakdown.feesReturnedCents -
            base.breakdown.stripeCostCents,
        },
      };
    case "payout_failed":
      return {
        ...base,
        failedPayout: { ...sampleRevenuePayouts[1], status: "failed" },
      };
  }
}
