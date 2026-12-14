/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { UpdatePrompt } from "../UpdatePrompt";
import { useUpdateAvailable } from "../useUpdateAvailable";

// The hook has its own tests (a fake Serwist). Here only what the bar shows and what its buttons call.
jest.mock("../useUpdateAvailable", () => ({ useUpdateAvailable: jest.fn() }));

const applyUpdate = jest.fn();
const dismiss = jest.fn();

function state(overrides: Partial<ReturnType<typeof useUpdateAvailable>> = {}) {
  jest.mocked(useUpdateAvailable).mockReturnValue({
    updateReady: true,
    takenOver: false,
    isApplying: false,
    applyUpdate,
    dismiss,
    ...overrides,
  });
}

beforeEach(() => {
  applyUpdate.mockReset();
  dismiss.mockReset();
});

describe("UpdatePrompt", () => {
  it("renders nothing while there is no update", () => {
    state({ updateReady: false });

    const { container } = render(<UpdatePrompt />);

    expect(container).toBeEmptyDOMElement();
  });

  it("says a new version is available, and that nothing happens until the person chooses", () => {
    state();
    render(<UpdatePrompt />);

    expect(screen.getByText("A new version is available")).toBeInTheDocument();
    expect(
      screen.getByText(/Your open work is not touched until you do/),
    ).toBeInTheDocument();
  });

  it("is announced politely (role status) and does not take the focus", () => {
    state();
    render(<UpdatePrompt />);

    expect(screen.getByRole("status")).toHaveTextContent(
      "A new version is available",
    );
    expect(document.body).toHaveFocus();
  });

  it("Refresh applies the update", async () => {
    state();
    render(<UpdatePrompt />);

    await userEvent.click(screen.getByRole("button", { name: "Refresh" }));

    expect(applyUpdate).toHaveBeenCalledTimes(1);
  });

  it("Later hides it", async () => {
    state();
    render(<UpdatePrompt />);

    await userEvent.click(screen.getByRole("button", { name: "Later" }));

    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(applyUpdate).not.toHaveBeenCalled();
  });

  it("while refreshing, Refresh is busy and Later is off", () => {
    state({ isApplying: true });
    render(<UpdatePrompt />);

    expect(screen.getByRole("button", { name: /Refresh/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Later" })).toBeDisabled();
  });

  it("when another tab already updated, says so", () => {
    state({ takenOver: true });
    render(<UpdatePrompt />);

    expect(screen.getByText(/updated in another tab/)).toBeInTheDocument();
  });
});
