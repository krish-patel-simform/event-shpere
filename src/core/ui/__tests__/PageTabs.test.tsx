/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { PageTabs } from "../PageTabs";

const tabs = [
  { key: "overview", label: "Overview", href: "/organizer/earnings" },
  {
    key: "transactions",
    label: "Transactions",
    href: "/organizer/earnings/transactions",
    count: 65,
  },
  {
    key: "payouts",
    label: "Payouts",
    href: "/organizer/earnings/payouts",
    count: 1300,
  },
] as const;

describe("PageTabs", () => {
  it("makes each tab a link to its own page", () => {
    render(
      <PageTabs label="Earnings sections" tabs={tabs} current="overview" />,
    );

    const nav = screen.getByRole("navigation", { name: "Earnings sections" });
    expect(nav).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Overview" })).toHaveAttribute(
      "href",
      "/organizer/earnings",
    );
    expect(screen.getByRole("link", { name: /Transactions/ })).toHaveAttribute(
      "href",
      "/organizer/earnings/transactions",
    );
  });

  it("marks only the current tab", () => {
    render(
      <PageTabs label="Earnings sections" tabs={tabs} current="transactions" />,
    );

    expect(screen.getByRole("link", { name: /Transactions/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Overview" })).not.toHaveAttribute(
      "aria-current",
    );
    expect(screen.getByRole("link", { name: /Payouts/ })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("shows a count next to the tabs that have one, with thousands separators", () => {
    render(
      <PageTabs label="Earnings sections" tabs={tabs} current="overview" />,
    );

    expect(screen.getByText("65")).toBeInTheDocument();
    expect(screen.getByText("1,300")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Overview" }),
    ).not.toHaveTextContent(/\d/);
  });
});
