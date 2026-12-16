/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AdminChartsDto } from "../../schemas/admin-dashboard.schemas";
import { AdminCharts } from "../admin/AdminCharts";

// ECharts needs a canvas (tested on its own in core/charts): a stand-in with the same name.
jest.mock("@/src/core/charts/EChart", () => ({
  EChart: ({ ariaLabel }: { ariaLabel: string }) => (
    <div role="img" aria-label={ariaLabel} />
  ),
}));

const charts: AdminChartsDto = {
  weeklySignups: [
    { weekStart: "2026-12-07", attendees: 83, organizerApplications: 1 },
    { weekStart: "2026-12-14", attendees: 96, organizerApplications: 3 },
  ],
  eventsByStatus: { published: 52, draft: 14, completed: 31, cancelled: 6 },
  accountsByRole: { user: 4701, speaker: 70, organizer: 37, admin: 4 },
};

describe("AdminCharts", () => {
  it("shows the sign-ups chart and both breakdowns from one answer", async () => {
    render(<AdminCharts charts={charts} />);

    expect(
      await screen.findByRole("img", {
        name: /New sign-ups over the last 2 weeks/,
      }),
    ).toBeInTheDocument();
    // The breakdown's numbers are readable without the bars.
    expect(
      screen.getByRole("img", { name: /103 events: 52 published, 14 draft/ }),
    ).toBeInTheDocument();
    expect(screen.getByText("4,701")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Manage users" })).toHaveAttribute(
      "href",
      "/admin/users",
    );
  });

  it("shows a skeleton while loading, not empty charts", () => {
    render(<AdminCharts charts={undefined} isLoading />);

    expect(
      screen.getByRole("status", { name: "Loading charts" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Events by status")).not.toBeInTheDocument();
  });

  it("shows the error with a Try again button that retries", async () => {
    const onRetry = jest.fn();
    render(
      <AdminCharts
        charts={undefined}
        error="Network error"
        onRetry={onRetry}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "We couldn't load the charts",
    );
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
