/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { InstallButton } from "../InstallButton";
import { useInstallPrompt, type InstallMode } from "../use-install-prompt";

jest.mock("../use-install-prompt");

const install = jest.fn().mockResolvedValue("accepted");

function showMode(mode: InstallMode) {
  jest.mocked(useInstallPrompt).mockReturnValue({ mode, install });
}

beforeEach(() => install.mockClear());

describe("InstallButton", () => {
  it("renders nothing when the app is installed or the browser cannot install it", () => {
    showMode("hidden");

    const { container } = render(<InstallButton />);

    expect(container).toBeEmptyDOMElement();
  });

  it("opens the browser's install dialog on Chrome / Edge", async () => {
    showMode("prompt");
    render(<InstallButton />);

    await userEvent.click(screen.getByRole("button", { name: "Install app" }));

    expect(install).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("explains Add to Home Screen on iOS instead of calling the browser", async () => {
    showMode("ios");
    render(<InstallButton />);

    await userEvent.click(screen.getByRole("button", { name: "Install app" }));

    const dialog = screen.getByRole("dialog", { name: "Install EventSphere" });
    expect(dialog).toHaveTextContent("Share");
    expect(dialog).toHaveTextContent("Add to Home Screen");
    expect(install).not.toHaveBeenCalled();
  });

  it("closes the iOS steps with Got it", async () => {
    showMode("ios");
    render(<InstallButton />);
    await userEvent.click(screen.getByRole("button", { name: "Install app" }));

    await userEvent.click(screen.getByRole("button", { name: "Got it" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
