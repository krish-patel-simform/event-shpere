/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Landmark } from "lucide-react";
import { CursorPagination } from "../CursorPagination";
import { DataTable, type DataColumn } from "../DataTable";
import { FilterSelect } from "../FilterSelect";
import { ListSkeleton } from "../ListSkeleton";
import { StateMessage } from "../StateMessage";

describe("StateMessage", () => {
  it("shows the title and the text, with a decorative icon", () => {
    const { container } = render(
      <StateMessage
        icon={Landmark}
        title="No payouts yet"
        text="Come back soon."
      />,
    );

    expect(screen.getByText("No payouts yet")).toBeInTheDocument();
    expect(screen.getByText("Come back soon.")).toBeInTheDocument();
    expect(container.querySelector("svg")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });

  it("shows the action under the text, only when there is one", () => {
    const { rerender } = render(
      <StateMessage
        icon={Landmark}
        title="Oops"
        text="Try again."
        action={<button type="button">Retry</button>}
      />,
    );
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();

    rerender(<StateMessage icon={Landmark} title="Oops" text="Try again." />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("adds the extra classes it is given", () => {
    const { container } = render(
      <StateMessage
        icon={Landmark}
        title="t"
        text="x"
        className="rounded-lg border"
      />,
    );
    expect(container.firstChild).toHaveClass("rounded-lg", "border", "py-12");
  });
});

describe("ListSkeleton", () => {
  it("is a named status region with one placeholder per cell and row, and a hidden sentence", () => {
    render(
      <ListSkeleton
        label="Loading payouts"
        rows={3}
        cells={["h-8 flex-1", "h-8 w-24"]}
      />,
    );

    const region = screen.getByRole("status", { name: "Loading payouts" });
    // 3 rows x 2 cells.
    expect(region.querySelectorAll(".animate-pulse > div")).toHaveLength(6);
    expect(region.querySelector(".animate-pulse > div")).toHaveClass(
      "h-8",
      "flex-1",
    );
    expect(within(region).getByText("Loading payouts…")).toHaveClass("sr-only");
  });

  it("draws no rows for 0 rows", () => {
    render(<ListSkeleton label="Loading" rows={0} cells={["h-8"]} />);
    expect(
      screen.getByRole("status").querySelectorAll(".animate-pulse"),
    ).toHaveLength(0);
  });
});

describe("FilterSelect", () => {
  const options = [
    { value: "all", label: "All types" },
    { value: "payout", label: "Payouts" },
  ] as const;

  it("is named by its label, shows the current value and lists every option", () => {
    render(
      <FilterSelect
        label="Type"
        value="payout"
        options={options}
        onChange={jest.fn()}
      />,
    );

    const select = screen.getByLabelText("Type");
    expect(select).toHaveValue("payout");
    expect(
      within(select)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["All types", "Payouts"]);
  });

  it("tells the change handler the chosen value", async () => {
    const onChange = jest.fn();
    render(
      <FilterSelect
        label="Type"
        value="all"
        options={options}
        onChange={onChange}
      />,
    );

    await userEvent
      .setup()
      .selectOptions(screen.getByLabelText("Type"), "payout");

    expect(onChange).toHaveBeenCalledWith("payout");
  });
});

describe("CursorPagination", () => {
  const noun = { one: "payout", other: "payouts" };
  const renderBar = (
    over: Partial<Parameters<typeof CursorPagination>[0]> = {},
  ) => {
    const handlers = {
      onPageSizeChange: jest.fn(),
      onPrevious: jest.fn(),
      onNext: jest.fn(),
    };
    render(
      <CursorPagination
        noun={noun}
        count={4}
        pageSize={10}
        hasPrevious
        hasNext
        {...handlers}
        {...over}
      />,
    );
    return handlers;
  };

  it("counts the rows of the page with the right noun", () => {
    renderBar({ count: 4 });
    expect(
      screen.getByText("4 payouts on this page, newest first"),
    ).toBeInTheDocument();
  });

  it("says 'payout', not 'payouts', for one row", () => {
    renderBar({ count: 1 });
    expect(
      screen.getByText("1 payout on this page, newest first"),
    ).toBeInTheDocument();
  });

  it("offers the page sizes and shows the current one", () => {
    renderBar({ pageSize: 25 });
    const select = screen.getByLabelText("Rows per page");
    expect(select).toHaveValue("25");
    expect(
      within(select)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["10", "25", "50"]);
  });

  it("sends the new page size as a number", async () => {
    const { onPageSizeChange } = renderBar();
    await userEvent
      .setup()
      .selectOptions(screen.getByLabelText("Rows per page"), "50");
    expect(onPageSizeChange).toHaveBeenCalledWith(50);
  });

  it("calls Previous and Next", async () => {
    const { onPrevious, onNext } = renderBar();
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: "Previous" }));
    await user.click(screen.getByRole("button", { name: "Next" }));

    expect(onPrevious).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it("disables Previous on the newest page and Next on the last one", () => {
    renderBar({ hasPrevious: false, hasNext: false });
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  it("is a navigation landmark named Pagination", () => {
    renderBar();
    expect(
      screen.getByRole("navigation", { name: "Pagination" }),
    ).toBeInTheDocument();
  });
});

describe("DataTable", () => {
  type Row = { id: string; name: string; cents: number };
  const columns: DataColumn<Row>[] = [
    { key: "name", header: "Name", cell: (row) => row.name },
    {
      key: "amount",
      header: "Amount",
      align: "right",
      cell: (row) => `$${row.cents / 100}`,
      cellClassName: (row) => (row.cents < 0 ? "text-danger" : "text-success"),
    },
    {
      key: "note",
      header: "Note",
      cell: () => "—",
      cellClassName: "text-muted",
    },
  ];
  const rows: Row[] = [
    { id: "a", name: "Ada", cents: 500 },
    { id: "b", name: "Bob", cents: -200 },
  ];

  it("has one header per column, scoped to the column, and one row per item", () => {
    render(
      <DataTable columns={columns} rows={rows} getRowKey={(row) => row.id} />,
    );

    const headers = screen.getAllByRole("columnheader");
    expect(headers.map((header) => header.textContent)).toEqual([
      "Name",
      "Amount",
      "Note",
    ]);
    headers.forEach((header) => expect(header).toHaveAttribute("scope", "col"));
    expect(screen.getAllByRole("row").slice(1)).toHaveLength(2);
  });

  it("shows what each cell returns for its row", () => {
    render(
      <DataTable columns={columns} rows={rows} getRowKey={(row) => row.id} />,
    );

    const bob = screen.getAllByRole("row")[2]!;
    expect(within(bob).getByText("Bob")).toBeInTheDocument();
    expect(within(bob).getByText("$-2")).toBeInTheDocument();
  });

  it("right-aligns the heading and the cells of a right column only", () => {
    render(
      <DataTable columns={columns} rows={rows} getRowKey={(row) => row.id} />,
    );

    expect(screen.getByRole("columnheader", { name: "Amount" })).toHaveClass(
      "text-right",
    );
    expect(screen.getByRole("columnheader", { name: "Name" })).not.toHaveClass(
      "text-right",
    );
    expect(screen.getByText("$5")).toHaveClass("text-right");
    expect(screen.getByText("Ada")).not.toHaveClass("text-right");
  });

  it("applies a fixed cell class to every row and a row-chosen one per row", () => {
    render(
      <DataTable columns={columns} rows={rows} getRowKey={(row) => row.id} />,
    );

    expect(screen.getByText("$5")).toHaveClass("text-success");
    expect(screen.getByText("$-2")).toHaveClass("text-danger");
    screen
      .getAllByText("—")
      .forEach((cell) => expect(cell).toHaveClass("text-muted"));
  });

  it("draws only the header when there are no rows", () => {
    render(
      <DataTable
        columns={columns}
        rows={[]}
        getRowKey={(row: Row) => row.id}
      />,
    );
    expect(screen.getAllByRole("row")).toHaveLength(1);
  });
});
