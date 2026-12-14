/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AdminKpisDto } from "../../schemas/admin-dashboard.schemas";
import { AdminKpiCards, registrationsTrend } from "../admin/AdminKpiCards";

const kpis: AdminKpisDto = {
  periodDays: 30,
  totalUsers: 4812,
  newUsers: 312,
  approvedOrganizers: 37,
  pendingOrganizers: 5,
  publishedEvents: 52,
  draftEvents: 14,
  registrations: 6940,
  registrationsChangePct: 11,
  suspendedUsers: 6,
};

describe("AdminKpiCards", () => {
  it("shows the five cards with their numbers and trend lines", () => {
    render(<AdminKpiCards kpis={kpis} />);

    expect(screen.getByText("Total users")).toBeInTheDocument();
    expect(screen.getByText("4,812")).toBeInTheDocument();
    expect(screen.getByText("▲ 312 new")).toBeInTheDocument();
    expect(screen.getByText("37")).toBeInTheDocument();
    expect(screen.getByText("5 awaiting approval")).toBeInTheDocument();
    expect(screen.getByText("52")).toBeInTheDocument();
    expect(screen.getByText("14 drafts in progress")).toBeInTheDocument();
    expect(screen.getByText("6,940")).toBeInTheDocument();
    expect(screen.getByText("▲ 11% vs last period")).toBeInTheDocument();
    expect(screen.getByText("Suspended users")).toBeInTheDocument();
    expect(screen.getByText("Suspended right now")).toBeInTheDocument();
  });

  it("shows a skeleton while loading, not zeros", () => {
    render(<AdminKpiCards kpis={undefined} isLoading />);

    expect(
      screen.getByRole("status", { name: "Loading platform numbers" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Total users")).not.toBeInTheDocument();
  });

  it("shows the error with a Try again button that retries", async () => {
    const onRetry = jest.fn();
    render(
      <AdminKpiCards
        kpis={undefined}
        error="Network error"
        onRetry={onRetry}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "We couldn't load the platform numbers",
    );
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe("registrationsTrend", () => {
  it.each([
    [11, "▲ 11% vs last period", "up"],
    [-8, "▼ 8% vs last period", "warning"],
    [0, "Same as last period", "neutral"],
    [null, "No earlier period to compare", "neutral"],
  ] as const)("%s → %s", (change, text, tone) => {
    expect(registrationsTrend(change)).toEqual({ text, tone });
  });
});
