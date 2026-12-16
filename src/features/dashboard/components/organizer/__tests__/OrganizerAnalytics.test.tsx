/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../../core/api-client/base-api.service";
import { organizerDashboardApiService } from "../../../api/organizer-dashboard-api.service";
import type {
  AttendanceDto,
  PollParticipationDto,
  TicketSalesDto,
} from "../../../schemas/organizer-analytics.schemas";
import { OrganizerAnalytics } from "../OrganizerAnalytics";
import { OrganizerRefreshButton } from "../OrganizerRefreshButton";

// ECharts needs a canvas (tested on its own in core/charts): a stand-in with the same name.
jest.mock("@/src/core/charts/EChart", () => ({
  EChart: ({ ariaLabel }: { ariaLabel: string }) => (
    <div role="img" aria-label={ariaLabel} />
  ),
}));

jest.mock("../../../api/organizer-dashboard-api.service", () => ({
  organizerDashboardApiService: {
    getKpis: jest.fn(),
    getTicketSales: jest.fn(),
    getAttendance: jest.fn(),
    getPollParticipation: jest.fn(),
  },
}));
const api = jest.mocked(organizerDashboardApiService);

const RANGE = { from: "2026-11-15", to: "2026-12-14" };

const sales: TicketSalesDto = {
  ...RANGE,
  days: [
    { date: "2026-12-01", amountCents: 30000, tickets: 2 },
    { date: "2026-12-02", amountCents: 15000, tickets: 1 },
  ],
  totalCents: 45000,
  totalTickets: 3,
};
const attendance: AttendanceDto = {
  ...RANGE,
  events: [
    {
      id: "22222222-2222-4222-8222-222222222222",
      title: "Design Systems Day",
      registered: 100,
      attended: 80,
    },
  ],
};
const polls: PollParticipationDto = {
  ...RANGE,
  slices: [
    { label: "Which track next?", voters: 40 },
    { label: "Other polls", voters: 10 },
  ],
  totalParticipations: 50,
};

function renderAnalytics(children: React.ReactNode = <OrganizerAnalytics />) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(<QueryClientProvider client={client}>{children}</QueryClientProvider>);
  return client;
}

beforeEach(() => {
  jest.clearAllMocks();
  api.getTicketSales.mockResolvedValue(sales);
  api.getAttendance.mockResolvedValue(attendance);
  api.getPollParticipation.mockResolvedValue(polls);
});

describe("OrganizerAnalytics", () => {
  it("sends its three requests at once, each chart showing a skeleton until its own answer", () => {
    api.getTicketSales.mockReturnValue(new Promise(() => undefined));
    api.getAttendance.mockReturnValue(new Promise(() => undefined));
    api.getPollParticipation.mockReturnValue(new Promise(() => undefined));

    renderAnalytics();

    expect(api.getTicketSales).toHaveBeenCalledTimes(1);
    expect(api.getAttendance).toHaveBeenCalledTimes(1);
    expect(api.getPollParticipation).toHaveBeenCalledTimes(1);
    expect(
      screen.getAllByRole("status", { name: "Loading chart" }),
    ).toHaveLength(3);
  });

  it("asks for the default range (none sent) on the 30 days that is chosen at first", async () => {
    renderAnalytics();

    await screen.findByText(/\$450 from 3 tickets/);
    expect(api.getTicketSales).toHaveBeenCalledWith({});
    expect(
      screen.getByRole("button", { name: "Last 30 days" }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("draws the three charts with a text alternative each (DASH-2, DASH-3, DASH-4)", async () => {
    renderAnalytics();

    expect(
      await screen.findByRole("img", {
        name: /Ticket sales from 15 Nov to 14 Dec: \$450 from 3 tickets/,
      }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("img", {
        name: /Attendance at 1 events .*80 of 100 registered people came/,
      }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("img", {
        name: /Poll participation .*50 votes across 2 slices/,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/80 of 100 registered came \(80%\)/),
    ).toBeInTheDocument();
  });

  it("has the exact numbers in tables hidden by a wrapping div", async () => {
    renderAnalytics();

    const table = await screen.findByRole("table", {
      name: "Ticket sales per day",
    });
    expect(table.parentElement).toHaveClass("sr-only");
    expect(within(table).getByRole("row", { name: /1 Dec/ })).toHaveTextContent(
      "$300",
    );
    expect(
      screen.getByRole("table", { name: "Voters per poll" }),
    ).toHaveTextContent("80%");
  });

  it("says so, in each chart, when there is nothing in the period", async () => {
    api.getTicketSales.mockResolvedValue({
      ...sales,
      days: [],
      totalCents: 0,
      totalTickets: 0,
    });
    api.getAttendance.mockResolvedValue({ ...attendance, events: [] });
    api.getPollParticipation.mockResolvedValue({
      ...polls,
      slices: [],
      totalParticipations: 0,
    });

    renderAnalytics();

    expect(
      await screen.findByText("No tickets were sold in this period."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("No event of yours has started in this period."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("No one voted in a poll in this period."),
    ).toBeInTheDocument();
  });

  it("asks the server for the last 7 days with both ends, and shows a skeleton, not the old numbers, until they arrive", async () => {
    const user = userEvent.setup();
    renderAnalytics();
    await screen.findByText(/\$450 from 3 tickets/);
    api.getTicketSales.mockReturnValue(new Promise(() => undefined));

    await user.click(screen.getByRole("button", { name: "Last 7 days" }));

    const request = api.getTicketSales.mock.calls.at(-1)?.[0];
    expect(request?.from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(request?.to).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(screen.queryByText(/\$450 from 3 tickets/)).not.toBeInTheDocument();
    expect(
      screen.getAllByRole("status", { name: "Loading chart" }).length,
    ).toBeGreaterThan(0);
  });

  it("falls back to the default and says why while a custom range is not complete", async () => {
    const user = userEvent.setup();
    renderAnalytics();
    await screen.findByText(/\$450 from 3 tickets/);

    await user.click(screen.getByRole("button", { name: "Custom" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Choose both a first and a last day.",
    );
    // Still the default request: the server is never sent half a range.
    expect(api.getTicketSales).toHaveBeenLastCalledWith({});
  });

  it("one chart failing does not hide the others, and Try again reloads only that one", async () => {
    const user = userEvent.setup();
    api.getAttendance.mockRejectedValueOnce(
      new ApiError(500, "SERVER_ERROR", "Attendance is unavailable"),
    );

    renderAnalytics();

    expect(
      await screen.findByText("Attendance is unavailable"),
    ).toBeInTheDocument();
    expect(await screen.findByText(/\$450 from 3 tickets/)).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: /Poll participation/ }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByRole("img", { name: /Attendance at 1 events/ }),
    ).toBeInTheDocument();
    expect(api.getAttendance).toHaveBeenCalledTimes(2);
    expect(api.getTicketSales).toHaveBeenCalledTimes(1);
    expect(api.getPollParticipation).toHaveBeenCalledTimes(1);
  });
});

describe("OrganizerRefreshButton", () => {
  it("reads every organizer block again, keeps the figures on screen meanwhile, and turns off while it runs", async () => {
    const user = userEvent.setup();
    renderAnalytics(
      <>
        <OrganizerRefreshButton />
        <OrganizerAnalytics />
      </>,
    );
    await screen.findByText(/\$450 from 3 tickets/);
    let finish: (value: TicketSalesDto) => void = () => undefined;
    api.getTicketSales.mockReturnValue(
      new Promise<TicketSalesDto>((resolve) => {
        finish = resolve;
      }),
    );

    await user.click(screen.getByRole("button", { name: "Refresh" }));

    // Read again, with the same range; the old figures stay until the new answer.
    expect(api.getTicketSales).toHaveBeenCalledTimes(2);
    expect(api.getAttendance).toHaveBeenCalledTimes(2);
    expect(api.getPollParticipation).toHaveBeenCalledTimes(2);
    expect(screen.getByText(/\$450 from 3 tickets/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refreshing…" })).toBeDisabled();

    finish({ ...sales, totalCents: 60000, totalTickets: 4 });

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Refresh" })).toBeEnabled(),
    );
    expect(screen.getByText(/\$600 from 4 tickets/)).toBeInTheDocument();
  });
});
