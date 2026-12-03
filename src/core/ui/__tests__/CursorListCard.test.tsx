/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Receipt } from "lucide-react";
import { CursorListCard } from "../CursorListCard";
import type { DataColumn } from "../DataTable";

type Row = { id: string; label: string };
const columns: DataColumn<Row>[] = [
  { key: "label", header: "Label", cell: (row) => row.label },
];
const rows: Row[] = [
  { id: "1", label: "First" },
  { id: "2", label: "Second" },
];

function setup(over: Partial<Parameters<typeof CursorListCard<Row>>[0]> = {}) {
  const handlers = {
    onRetry: jest.fn(),
    onPageSizeChange: jest.fn(),
    onPrevious: jest.fn(),
    onNext: jest.fn(),
  };
  render(
    <CursorListCard<Row>
      state="ready"
      rows={rows}
      columns={columns}
      getRowKey={(row) => row.id}
      icon={Receipt}
      filters={<span>the filters</span>}
      source="live"
      loading={{ label: "Loading things", rows: 2, cells: ["h-8 flex-1"] }}
      error={{ title: "Could not load", text: "Not your fault." }}
      empty={{ title: "Nothing here", text: "Add one." }}
      onRetry={handlers.onRetry}
      pagination={{
        noun: { one: "thing", other: "things" },
        pageSize: 10,
        hasPrevious: false,
        hasNext: true,
        onPageSizeChange: handlers.onPageSizeChange,
        onPrevious: handlers.onPrevious,
        onNext: handlers.onNext,
      }}
      {...over}
    />,
  );
  return handlers;
}

describe("CursorListCard", () => {
  it("always shows the filters and where the data comes from", () => {
    setup({ source: "static" });
    expect(screen.getByText("the filters")).toBeInTheDocument();
    expect(screen.getByText("Static")).toBeInTheDocument();
  });

  it("when ready shows the table and the pagination with the row count", () => {
    setup();

    expect(screen.getByText("Second")).toBeInTheDocument();
    expect(screen.getByText("Live")).toBeInTheDocument();
    expect(
      screen.getByText("2 things on this page, newest first"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("while loading shows only the skeleton: no rows, no message, no pagination", () => {
    setup({ state: "loading" });

    expect(
      screen.getByRole("status", { name: "Loading things" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByText("Nothing here")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("navigation", { name: "Pagination" }),
    ).not.toBeInTheDocument();
  });

  it("on error shows the message and a Try again button that retries", async () => {
    const { onRetry } = setup({ state: "error" });

    expect(screen.getByText("Could not load")).toBeInTheDocument();
    expect(screen.getByText("Not your fault.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("navigation", { name: "Pagination" }),
    ).not.toBeInTheDocument();

    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("with no rows shows the empty message and its action, and no table", () => {
    setup({
      rows: [],
      empty: {
        title: "Nothing here",
        text: "Add one.",
        action: <button type="button">Clear filters</button>,
      },
    });

    expect(screen.getByText("Nothing here")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Clear filters" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("with no rows and nowhere to go shows no pagination", () => {
    setup({
      rows: [],
      pagination: {
        noun: { one: "thing", other: "things" },
        pageSize: 10,
        hasPrevious: false,
        hasNext: false,
        onPageSizeChange: jest.fn(),
        onPrevious: jest.fn(),
        onNext: jest.fn(),
      },
    });
    expect(
      screen.queryByRole("navigation", { name: "Pagination" }),
    ).not.toBeInTheDocument();
  });

  it("with no rows but a page to go back to keeps the pagination, so the user is not stuck", () => {
    setup({
      rows: [],
      pagination: {
        noun: { one: "thing", other: "things" },
        pageSize: 10,
        hasPrevious: true,
        hasNext: false,
        onPageSizeChange: jest.fn(),
        onPrevious: jest.fn(),
        onNext: jest.fn(),
      },
    });
    expect(screen.getByRole("button", { name: "Previous" })).toBeEnabled();
  });

  it("passes the pagination clicks on", async () => {
    const { onNext } = setup();
    await userEvent.setup().click(screen.getByRole("button", { name: "Next" }));
    expect(onNext).toHaveBeenCalledTimes(1);
  });
});
