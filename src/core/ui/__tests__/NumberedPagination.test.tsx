/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NumberedPagination } from "../NumberedPagination";

function setup(
  over: Partial<React.ComponentProps<typeof NumberedPagination>> = {},
) {
  const onPageChange = jest.fn();
  const onPageSizeChange = jest.fn();
  render(
    <NumberedPagination
      page={1}
      pageSize={10}
      total={14}
      itemCount={10}
      onPageChange={onPageChange}
      onPageSizeChange={onPageSizeChange}
      {...over}
    />,
  );
  return { onPageChange, onPageSizeChange };
}

describe("NumberedPagination", () => {
  it("says where the page sits", () => {
    setup();
    expect(screen.getByText("Showing 1–10 of 14")).toBeInTheDocument();
  });

  it("shows the short last page and disables Next there", () => {
    setup({ page: 2, itemCount: 4 });
    expect(screen.getByText("Showing 11–14 of 14")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Previous" })).toBeEnabled();
  });

  it("shows 0–0 for an empty list", () => {
    setup({ total: 0, itemCount: 0 });
    expect(screen.getByText("Showing 0–0 of 0")).toBeInTheDocument();
  });

  it("marks the current page and goes to another", async () => {
    const user = userEvent.setup();
    const { onPageChange } = setup();

    expect(screen.getByRole("button", { name: "Page 1" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await user.click(screen.getByRole("button", { name: "Page 2" }));
    expect(onPageChange).toHaveBeenLastCalledWith(2);
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(onPageChange).toHaveBeenLastCalledWith(2);
  });

  it("reports a new page size, from the sizes it was given", async () => {
    const user = userEvent.setup();
    const { onPageSizeChange } = setup({ pageSizes: [5, 20] });

    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "5",
      "20",
    ]);
    await user.selectOptions(screen.getByLabelText("Rows per page"), "20");
    expect(onPageSizeChange).toHaveBeenCalledWith(20);
  });
});
