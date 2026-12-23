/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { renderWithClient as render } from "../../__fixtures__/render";
import { earningsApiService } from "../../api/earnings-api.service";
import type {
  EarningsEventsMeta,
  EarningsEventsQuery,
  EventEarningsDto,
} from "../../schemas/earnings-events.schemas";
import { EarningsByEventTable } from "../EarningsByEventTable";

jest.mock("../../api/earnings-api.service", () => ({
  earningsApiService: { listEventEarnings: jest.fn() },
}));
const api = jest.mocked(earningsApiService);

// Twelve events, "Event 01" ... "Event 12", each with $100 sold and 2 tickets.
const EVENTS: EventEarningsDto[] = Array.from({ length: 12 }, (_, index) => {
  const number = String(index + 1).padStart(2, "0");
  return {
    id: `eeeeeeee-eeee-4eee-8eee-${number.padStart(12, "0")}`,
    title: `Event ${number}`,
    tickets: 2,
    seats: 0,
    salesCents: 10_000,
    refundedCents: 0,
    netCents: 10_000,
  };
});

/** What the server answers: it searches by title, counts, totals and cuts the page. */
function serve(events: readonly EventEarningsDto[]) {
  return async (query: EarningsEventsQuery) => {
    const needle = query.search?.toLowerCase();
    const matching = needle
      ? events.filter((event) => event.title.toLowerCase().includes(needle))
      : [...events];
    const sum = (pick: (event: EventEarningsDto) => number) =>
      matching.reduce((total, event) => total + pick(event), 0);
    const meta: EarningsEventsMeta = {
      page: query.page,
      pageSize: query.pageSize,
      total: matching.length,
      totals: {
        tickets: sum((event) => event.tickets),
        seats: sum((event) => event.seats),
        salesCents: sum((event) => event.salesCents),
        refundedCents: sum((event) => event.refundedCents),
        netCents: sum((event) => event.netCents),
      },
    };
    const start = (query.page - 1) * query.pageSize;
    return { items: matching.slice(start, start + query.pageSize), meta };
  };
}

const renderCard = (period: EarningsEventsQuery["period"] = "30_days") =>
  render(<EarningsByEventTable period={period} rangeLabel="2 Nov – 1 Dec" />);

const card = () => screen.getByRole("region", { name: "Earnings by event" });
const eventRows = () =>
  within(card())
    .queryAllByRole("row")
    .filter((row) => within(row).queryByText(/^Event \d\d$/) !== null);
const searchBox = () =>
  within(card()).getByRole("searchbox", { name: "Search events by title" });
const lastQuery = () =>
  api.listEventEarnings.mock.calls[
    api.listEventEarnings.mock.calls.length - 1
  ][0];

beforeEach(() => {
  jest.resetAllMocks();
  api.listEventEarnings.mockImplementation(serve(EVENTS));
});

describe("EarningsByEventTable: reading a page", () => {
  it("shows a skeleton while the page is read, then the rows, the count and the Total of every event", async () => {
    renderCard("90_days");

    expect(
      within(card()).getByRole("status", {
        name: "Loading earnings by event",
      }),
    ).toBeInTheDocument();
    expect(await within(card()).findByText("Event 01")).toBeInTheDocument();
    expect(api.listEventEarnings).toHaveBeenCalledWith({
      period: "90_days",
      search: undefined,
      page: 1,
      pageSize: 10,
    });
    expect(eventRows()).toHaveLength(10);
    expect(within(card()).getByText("Showing 1–10 of 12")).toBeVisible();
    // Two tickets and $100 for each of the twelve events, not only the ten on screen.
    const total = within(card()).getByText("Total").closest("tr")!;
    expect(within(total).getByText("24")).toBeInTheDocument();
    expect(within(total).getAllByText("$1,200")).toHaveLength(2);
    expect(
      within(card()).getByText(/what you receive, without the platform fee/),
    ).toBeInTheDocument();
  });

  it("shows a refund as a negative figure and a dash when nothing was refunded", async () => {
    api.listEventEarnings.mockImplementation(
      serve([
        { ...EVENTS[0], refundedCents: 2_500, netCents: 7_500 },
        EVENTS[1],
      ]),
    );
    renderCard();

    // The refund shows on its row and in the Total row; the other event shows a dash.
    expect(await within(card()).findAllByText("−$25")).toHaveLength(2);
    expect(within(card()).getAllByText("—").length).toBeGreaterThan(0);
  });

  it("says so, with no search box, when no event had sales in the period", async () => {
    api.listEventEarnings.mockImplementation(serve([]));
    renderCard();

    expect(
      await within(card()).findByText("No sales for any event in this period."),
    ).toBeVisible();
    expect(
      within(card()).queryByRole("searchbox", {
        name: "Search events by title",
      }),
    ).toBeNull();
    expect(
      within(card()).queryByRole("navigation", { name: "Pagination" }),
    ).toBeNull();
  });

  it("says what failed and reads again on Try again", async () => {
    const user = userEvent.setup();
    api.listEventEarnings.mockRejectedValueOnce(
      new ApiError(500, "INTERNAL_ERROR", "Something went wrong on our side"),
    );
    renderCard();

    expect(
      await within(card()).findByText("We couldn't load earnings by event"),
    ).toBeVisible();
    expect(
      within(card()).getByText("Something went wrong on our side"),
    ).toBeVisible();
    // The search box stays, so the person is not stuck.
    expect(searchBox()).toBeVisible();

    await user.click(within(card()).getByRole("button", { name: "Try again" }));

    expect(await within(card()).findByText("Event 01")).toBeVisible();
    expect(api.listEventEarnings).toHaveBeenCalledTimes(2);
  });
});

describe("EarningsByEventTable: paging (the server cuts the pages)", () => {
  it("asks the server for the next page, and shows the short last page", async () => {
    const user = userEvent.setup();
    renderCard();
    await within(card()).findByText("Event 01");

    await user.click(within(card()).getByRole("button", { name: "Next" }));

    expect(await within(card()).findByText("Event 11")).toBeVisible();
    expect(lastQuery()).toMatchObject({ page: 2, pageSize: 10 });
    expect(eventRows()).toHaveLength(2);
    expect(within(card()).getByText("Showing 11–12 of 12")).toBeVisible();
    expect(within(card()).queryByText("Event 01")).toBeNull();
    // The Total is still every event, not the two on this page.
    const total = within(card()).getByText("Total").closest("tr")!;
    expect(within(total).getByText("24")).toBeInTheDocument();
  });

  it("shows a skeleton for a page it has not read, never the previous rows", async () => {
    const user = userEvent.setup();
    renderCard();
    await within(card()).findByText("Event 01");
    api.listEventEarnings.mockReturnValue(new Promise(() => undefined));

    await user.click(within(card()).getByRole("button", { name: "Page 2" }));

    expect(
      within(card()).getByRole("status", {
        name: "Loading earnings by event",
      }),
    ).toBeInTheDocument();
    expect(within(card()).queryByText("Event 01")).toBeNull();
  });

  it("changes the page size, asks for it, and goes back to the first page", async () => {
    const user = userEvent.setup();
    renderCard();
    await within(card()).findByText("Event 01");
    await user.click(within(card()).getByRole("button", { name: "Page 2" }));
    await within(card()).findByText("Event 11");

    await user.selectOptions(
      await within(card()).findByLabelText("Rows per page"),
      "5",
    );

    expect(await within(card()).findByText("Event 01")).toBeVisible();
    expect(lastQuery()).toMatchObject({ page: 1, pageSize: 5 });
    expect(eventRows()).toHaveLength(5);
    expect(within(card()).getByText("Showing 1–5 of 12")).toBeVisible();
  });

  it("goes back to the first page when the server answers an empty page after the data shrank", async () => {
    const user = userEvent.setup();
    renderCard();
    await within(card()).findByText("Event 01");
    // Page 2 now holds nothing (an event's sales fell out of the period), but page 1 still has rows.
    api.listEventEarnings.mockImplementation(async (query) =>
      query.page > 1
        ? {
            items: [],
            meta: {
              page: query.page,
              pageSize: query.pageSize,
              total: 3,
              totals: {
                tickets: 6,
                seats: 0,
                salesCents: 30_000,
                refundedCents: 0,
                netCents: 30_000,
              },
            },
          }
        : serve(EVENTS.slice(0, 3))(query),
    );

    await user.click(within(card()).getByRole("button", { name: "Page 2" }));

    await waitFor(() => expect(lastQuery()).toMatchObject({ page: 1 }));
    expect(await within(card()).findByText("Showing 1–3 of 3")).toBeVisible();
  });
});

describe("EarningsByEventTable: search (the server searches)", () => {
  it("waits for the typing to settle, then asks for page 1 of that search, and the Total follows it", async () => {
    const user = userEvent.setup();
    renderCard();
    await within(card()).findByText("Event 01");
    await user.click(within(card()).getByRole("button", { name: "Page 2" }));
    await within(card()).findByText("Event 11");
    const callsBefore = api.listEventEarnings.mock.calls.length;

    await user.type(searchBox(), "EVENT 1");

    // One request for the settled text, not one per keystroke.
    await waitFor(() =>
      expect(lastQuery()).toMatchObject({ search: "EVENT 1", page: 1 }),
    );
    expect(
      api.listEventEarnings.mock.calls
        .slice(callsBefore)
        .filter(([query]) => query.search !== undefined),
    ).toHaveLength(1);
    // "Event 10", "Event 11" and "Event 12" match.
    await waitFor(() =>
      expect(
        eventRows().map(
          (row) => within(row).getByText(/^Event \d\d$/).textContent,
        ),
      ).toEqual(["Event 10", "Event 11", "Event 12"]),
    );
    expect(within(card()).getByText("Showing 1–3 of 3")).toBeVisible();
    const total = within(card())
      .getByText("Total of matching events")
      .closest("tr")!;
    expect(within(total).getByText("6")).toBeInTheDocument();
    expect(within(total).getAllByText("$300")).toHaveLength(2);
  });

  it("trims the text it sends, and sends no search for spaces", async () => {
    const user = userEvent.setup();
    renderCard();
    await within(card()).findByText("Event 01");

    await user.type(searchBox(), "  ");
    // Spaces are no search: wait past the delay and check nothing was asked.
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(
      api.listEventEarnings.mock.calls.every(
        ([query]) => query.search === undefined,
      ),
    ).toBe(true);

    await user.type(searchBox(), " 05 ");
    await waitFor(() => expect(lastQuery()).toMatchObject({ search: "05" }));
  });

  it("says no event matches, keeps the search box, and shows the table again when it is cleared", async () => {
    const user = userEvent.setup();
    renderCard();
    await within(card()).findByText("Event 01");

    await user.type(searchBox(), "zzz");

    expect(await within(card()).findByText(/No event matches/)).toBeVisible();
    expect(within(card()).queryByRole("table")).toBeNull();
    expect(
      within(card()).queryByRole("navigation", { name: "Pagination" }),
    ).toBeNull();
    expect(searchBox()).toHaveValue("zzz");

    await user.clear(searchBox());

    expect(await within(card()).findByRole("table")).toBeVisible();
    expect(eventRows()).toHaveLength(10);
    expect(within(card()).getByText("Total")).toBeVisible();
  });
});
