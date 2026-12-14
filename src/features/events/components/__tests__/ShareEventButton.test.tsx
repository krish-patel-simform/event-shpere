/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ShareEventButton } from "../ShareEventButton";

const URL_OF_EVENT = `${window.location.origin}/events/tech-conf-2026`;

type Browser = { share?: unknown; clipboard?: unknown };

/** navigator members are read-only getters in jsdom: define them per test. */
function setNavigator(members: Browser) {
  for (const [key, value] of Object.entries(members)) {
    Object.defineProperty(navigator, key, { value, configurable: true });
  }
}

afterEach(() => setNavigator({ share: undefined, clipboard: undefined }));

/**
 * `browser` is what this browser can do. By default it has neither the share sheet nor the
 * clipboard. It is set AFTER userEvent.setup(), which installs a clipboard stub of its own.
 */
const setup = (browser: Browser = {}) => {
  const user = userEvent.setup();
  setNavigator({ share: undefined, clipboard: undefined, ...browser });
  render(
    <ShareEventButton
      slug="tech-conf-2026"
      title="Tech Conf"
      description="Two days of talks"
    />,
  );
  return user;
};

const openDialog = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole("button", { name: "Share" }));
  return screen.getByRole("dialog", { name: "Share this event" });
};

describe("ShareEventButton", () => {
  it("shows only the Share button until it is clicked", () => {
    setup();
    expect(screen.getByRole("button", { name: "Share" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Event link")).not.toBeInTheDocument();
  });

  it("opens a dialog with the public link of the event in a read-only field", async () => {
    const user = setup();
    await openDialog(user);

    const field = screen.getByLabelText("Event link");
    expect(field).toHaveValue(URL_OF_EVENT);
    expect(field).toHaveAttribute("readonly");
  });

  it("shows the title and description the link will carry", async () => {
    const user = setup();
    const dialog = await openDialog(user);

    expect(dialog).toHaveTextContent("Tech Conf");
    expect(dialog).toHaveTextContent("Two days of talks");
  });

  it("copies the link and says so, for everyone", async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    const user = setup({ clipboard: { writeText } });
    await openDialog(user);

    await user.click(screen.getByRole("button", { name: "Copy" }));

    expect(writeText).toHaveBeenCalledWith(URL_OF_EVENT);
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Link copied to the clipboard",
    );
  });

  it("tells the person to copy by hand when the browser refuses the clipboard", async () => {
    const user = setup(); // no clipboard at all
    await openDialog(user);

    await user.click(screen.getByRole("button", { name: "Copy" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Select the link and copy it",
    );
    expect(screen.getByLabelText("Event link")).toHaveFocus();
    expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument();
  });

  it("has no Share… button on a browser without the share sheet", async () => {
    const user = setup();
    await openDialog(user);
    expect(
      screen.queryByRole("button", { name: "Share…" }),
    ).not.toBeInTheDocument();
  });

  it("opens the share sheet with the title, a message and the link", async () => {
    const share = jest.fn().mockResolvedValue(undefined);
    const user = setup({ share });
    await openDialog(user);

    await user.click(screen.getByRole("button", { name: "Share…" }));

    expect(share).toHaveBeenCalledWith({
      title: "Tech Conf",
      text: "Two days of talks",
      url: URL_OF_EVENT,
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("is quiet when the person closes the share sheet (AbortError)", async () => {
    const user = setup({
      share: jest.fn().mockRejectedValue(new DOMException("x", "AbortError")),
    });
    await openDialog(user);

    await user.click(screen.getByRole("button", { name: "Share…" }));

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("points to Copy when the share sheet fails for another reason", async () => {
    const user = setup({
      share: jest
        .fn()
        .mockRejectedValue(new DOMException("x", "NotAllowedError")),
    });
    await openDialog(user);

    await user.click(screen.getByRole("button", { name: "Share…" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Sharing did not start. Copy the link instead.",
    );
  });

  it("closes, and starts fresh (not Copied) when opened again", async () => {
    const user = setup({
      clipboard: { writeText: jest.fn().mockResolvedValue(undefined) },
    });
    await openDialog(user);
    await user.click(screen.getByRole("button", { name: "Copy" }));
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();

    // Two "Close" buttons: the X in the header and the one in the footer.
    await user.click(screen.getAllByRole("button", { name: "Close" })[1]);
    expect(screen.queryByLabelText("Event link")).not.toBeInTheDocument();

    await openDialog(user);
    expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument();
  });
});
