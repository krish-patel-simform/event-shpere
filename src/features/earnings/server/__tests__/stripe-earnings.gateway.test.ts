import { listPayouts, listPayoutsPage } from "../stripe-earnings.gateway";

jest.mock("server-only", () => ({}));
jest.mock("../../../../config/env", () => ({
  env: { STRIPE_SECRET_KEY: "sk_test_x" },
}));

// The gateway builds its own client at import time, so the package itself is mocked.
const mockList = jest.fn();
jest.mock("stripe", () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({
    payouts: { list: (...args: unknown[]) => mockList(...args) },
  })),
}));

function stripePayout(id: string, status: string) {
  return {
    id,
    status,
    amount: 12_345,
    created: 1_764_000_000,
    arrival_date: 1_764_100_000,
    destination: null,
    failure_code: null,
  };
}

const page = (data: ReturnType<typeof stripePayout>[], hasMore = false) => ({
  data,
  has_more: hasMore,
});

let consoleError: jest.SpyInstance;
beforeEach(() => {
  mockList.mockReset();
  consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => consoleError.mockRestore());

describe("listPayoutsPage: a payout with a status we do not know", () => {
  it("is left out of the page, and reported with its id and status only", async () => {
    mockList.mockResolvedValue(
      page([
        stripePayout("po_known0001", "paid"),
        stripePayout("po_future001", "held_for_review"),
      ]),
    );

    const { payouts } = await listPayoutsPage("acct_1", { limit: 10 });

    expect(payouts.map((payout) => payout.id)).toEqual(["po_known0001"]);
    expect(consoleError).toHaveBeenCalledTimes(1);
    const reported = JSON.stringify(consoleError.mock.calls[0]);
    expect(reported).toContain("po_future001");
    expect(reported).toContain("held_for_review");
    // Never the amount.
    expect(reported).not.toContain("12345");
  });

  it("reports nothing when every status is known", async () => {
    mockList.mockResolvedValue(
      page([
        stripePayout("po_known0001", "paid"),
        stripePayout("po_known0002", "in_transit"),
      ]),
    );

    const { payouts } = await listPayoutsPage("acct_1", { limit: 10 });

    expect(payouts).toHaveLength(2);
    expect(consoleError).not.toHaveBeenCalled();
  });
});

describe("listPayouts: a payout with a status we do not know", () => {
  it("is left out of the list and reported too", async () => {
    mockList.mockReturnValue({
      autoPagingToArray: jest
        .fn()
        .mockResolvedValue([
          stripePayout("po_known0001", "paid"),
          stripePayout("po_future001", "held_for_review"),
        ]),
    });

    const { payouts } = await listPayouts("acct_1", { max: 50 });

    expect(payouts.map((payout) => payout.id)).toEqual(["po_known0001"]);
    expect(JSON.stringify(consoleError.mock.calls[0])).toContain(
      "po_future001",
    );
  });
});
