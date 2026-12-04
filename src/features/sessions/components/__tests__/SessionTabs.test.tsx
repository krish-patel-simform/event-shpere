/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useSearchParams } from "next/navigation";
import { SessionTabs } from "../SessionTabs";

jest.mock("next/navigation", () => ({ useSearchParams: jest.fn() }));
const searchParams = jest.mocked(useSearchParams);

function show(query: string) {
  searchParams.mockReturnValue(
    new URLSearchParams(query) as unknown as ReturnType<typeof useSearchParams>,
  );
  return render(
    <SessionTabs
      mainLabel="Overview"
      main={<p>Overview content</p>}
      polls={<p>Polls content</p>}
    />,
  );
}

describe("SessionTabs", () => {
  it("opens on the page's own content by default", () => {
    show("");

    expect(
      screen.getByRole("tab", { name: "Overview", selected: true }),
    ).toBeInTheDocument();
    expect(screen.getByText("Overview content")).toBeVisible();
    expect(screen.getByText("Polls content")).not.toBeVisible();
  });

  it("opens on Polls when the address says ?tab=polls (where an overview row leads)", () => {
    show("tab=polls");

    expect(
      screen.getByRole("tab", { name: "Polls", selected: true }),
    ).toBeInTheDocument();
    expect(screen.getByText("Polls content")).toBeVisible();
    expect(screen.getByText("Overview content")).not.toBeVisible();
  });

  it("ignores a tab it does not know", () => {
    show("tab=nonsense");

    expect(
      screen.getByRole("tab", { name: "Overview", selected: true }),
    ).toBeInTheDocument();
  });

  it("still lets the person switch tabs", async () => {
    const user = userEvent.setup();
    show("tab=polls");

    await user.click(screen.getByRole("tab", { name: "Overview" }));

    expect(screen.getByText("Overview content")).toBeVisible();
  });
});
