/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { UpcomingEventDto } from "../../schemas/admin-dashboard.schemas";
import { UpcomingEventsCard } from "../admin/UpcomingEventsCard";

const published: UpcomingEventDto = {
  id: "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e01",
  slug: "design-systems-engineering-day",
  title: "Design Systems Engineering Day",
  status: "published",
  startAt: "2026-12-20T04:30:00.000Z",
  endAt: "2026-12-20T12:30:00.000Z",
  timezone: "Asia/Kolkata",
  venue: { name: "Hyatt Regency", city: "Pune" },
  organizer: {
    id: "9a0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d",
    name: "Kinetic Events",
  },
  capacity: 200,
  registered: 188,
};
const draft: UpcomingEventDto = {
  ...published,
  id: "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e02",
  title: "Fintech Product Forum",
  status: "draft",
  venue: null,
  capacity: null,
  registered: 0,
};

function renderCard(
  events: UpcomingEventDto[],
  props: {
    isLoading?: boolean;
    error?: string | null;
    onRetry?: () => void;
  } = {},
) {
  render(
    <UpcomingEventsCard
      events={events}
      viewAllHref="/admin/events"
      isLoading={props.isLoading}
      error={props.error}
      onRetry={props.onRetry}
    />,
  );
}

describe("UpcomingEventsCard", () => {
  it("shows an event with its date tile, organizer, city, status and seats", () => {
    renderCard([published]);

    const row = screen.getByRole("row", {
      name: /Design Systems Engineering Day/,
    });
    expect(
      within(row).getByRole("link", { name: "Design Systems Engineering Day" }),
    ).toHaveAttribute("href", `/organizer/events/${published.id}`);
    expect(within(row).getByText("Kinetic Events · Pune")).toBeInTheDocument();
    expect(within(row).getByText("20 Dec 2026")).toBeInTheDocument();
    expect(within(row).getByText("Published")).toBeInTheDocument();
    expect(within(row).getByText("188 / 200")).toBeInTheDocument();
    expect(
      within(row).getByRole("progressbar", {
        name: "Seats taken for Design Systems Engineering Day",
      }),
    ).toHaveAttribute("aria-valuenow", "188");
    expect(
      screen.getByRole("link", { name: "View all events" }),
    ).toHaveAttribute("href", "/admin/events");
  });

  it("shows the date tile in the event's own time zone", () => {
    // 20:00 UTC on 31 Dec is already 1 Jan in India.
    renderCard([
      {
        ...published,
        startAt: "2026-12-31T20:00:00.000Z",
        endAt: "2027-01-01T05:00:00.000Z",
      },
    ]);

    // The tile's month and day (its own elements), and the written date say the same.
    expect(screen.getByText("Jan")).toBeInTheDocument();
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText("1 Jan 2027")).toBeInTheDocument();
  });

  it("a draft without a venue says so, and its registrations are not open", () => {
    renderCard([draft]);

    const row = screen.getByRole("row", { name: /Fintech Product Forum/ });
    expect(
      within(row).getByText("Kinetic Events · No venue yet"),
    ).toBeVisible();
    expect(within(row).getByText("Draft")).toBeInTheDocument();
    expect(within(row).getByText("Not open")).toBeInTheDocument();
    expect(within(row).queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("a published event with no capacity shows the count and no bar", () => {
    renderCard([{ ...published, capacity: null, registered: 1200 }]);

    expect(screen.getByText("1,200 registered")).toBeInTheDocument();
    expect(screen.getByText(/no limit/)).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("an event with every seat taken keeps the bar full", () => {
    renderCard([{ ...published, registered: 200 }]);

    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "200",
    );
  });

  it("an empty list says so instead of an empty table", () => {
    renderCard([]);

    expect(screen.getByText("No upcoming events.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("shows a skeleton while the first load runs", () => {
    renderCard([], { isLoading: true });

    expect(
      screen.getByRole("status", { name: "Loading upcoming events" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("No upcoming events.")).not.toBeInTheDocument();
  });

  it("shows the error with a Try again button that retries", async () => {
    const onRetry = jest.fn();
    renderCard([], { error: "Network error", onRetry });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "We couldn't load the upcoming events",
    );
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
