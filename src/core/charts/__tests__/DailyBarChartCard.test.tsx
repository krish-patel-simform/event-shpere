/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DailyBarChartCard } from "../DailyBarChartCard";
import type { DailyBar } from "../daily-bar-option";

// ECharts needs a canvas (tested on its own): a stand-in with the same name.
jest.mock("../EChart", () => ({
  EChart: ({ ariaLabel }: { ariaLabel: string }) => (
    <div role="img" aria-label={ariaLabel} />
  ),
}));

const bars: DailyBar[] = [
  { key: "2026-11-12", label: "Thu 12 Nov", count: 2, amount: 79_800 },
  { key: "2026-11-13", label: "Fri 13 Nov", count: 1, amount: -100_100 },
];

const money = (cents: number) => `$${(cents / 100).toLocaleString("en-US")}`;

function setup(
  over: Partial<React.ComponentProps<typeof DailyBarChartCard>> = {},
) {
  return render(
    <DailyBarChartCard
      title="Earnings per day"
      description="After refunds"
      bars={bars}
      amountHeading="Earned"
      formatAmount={money}
      ariaLabel="Earnings per day, 12 to 13 Nov"
      {...over}
    />,
  );
}

describe("DailyBarChartCard", () => {
  it("shows the chart first, named for screen readers", async () => {
    setup();
    expect(
      await screen.findByRole("img", {
        name: "Earnings per day, 12 to 13 Nov",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Chart" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("switches to a table of the same numbers", async () => {
    const user = userEvent.setup();
    setup();

    await user.click(screen.getByRole("button", { name: "Table" }));

    const table = screen.getByRole("table");
    expect(
      within(table).getByRole("columnheader", { name: "Payments" }),
    ).toBeInTheDocument();
    expect(
      within(table).getByRole("columnheader", { name: "Earned" }),
    ).toBeInTheDocument();
    const [first, second] = within(table).getAllByRole("row").slice(1);
    expect(within(first).getByText("Thu 12 Nov")).toBeInTheDocument();
    expect(within(first).getByText("$798")).toBeInTheDocument();
    // A day below zero is written with a minus sign, never hidden.
    expect(within(second).getByText("−$1,001")).toBeInTheDocument();
    expect(screen.getByText(/Same numbers as the chart/)).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("goes back to the chart", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole("button", { name: "Table" }));
    await user.click(screen.getByRole("button", { name: "Chart" }));
    expect(await screen.findByRole("img")).toBeInTheDocument();
  });

  it("uses the headings it was given", async () => {
    const user = userEvent.setup();
    setup({
      amountHeading: "Fees",
      countHeading: "Orders",
      groupHeading: "Week",
    });
    await user.click(screen.getByRole("button", { name: "Table" }));
    expect(
      screen.getByRole("columnheader", { name: "Week" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("columnheader", { name: "Orders" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("columnheader", { name: "Fees" }),
    ).toBeInTheDocument();
  });

  it("says so when there is nothing to show", () => {
    setup({ bars: [], emptyText: "Nothing in this period." });
    expect(screen.getByText("Nothing in this period.")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});
