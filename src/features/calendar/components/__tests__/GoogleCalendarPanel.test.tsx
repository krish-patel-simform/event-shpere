/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { CalendarStatusDto } from "../../schemas/calendar.schemas";
import { GoogleCalendarPanel } from "../GoogleCalendarPanel";

const notConnected: CalendarStatusDto = { connected: false };
const connected: CalendarStatusDto = {
  connected: true,
  googleEmail: "riya@gmail.com",
  status: "connected",
  autoSync: false,
  connectedAt: "2026-12-08T10:00:00.000Z",
};
const needsReconnect: CalendarStatusDto = {
  ...connected,
  status: "needs_reconnect",
};

type Props = Partial<Parameters<typeof GoogleCalendarPanel>[0]>;

function setup(props: Props = {}) {
  const handlers = {
    onConnect: jest.fn(),
    onSync: jest.fn(),
    onRemove: jest.fn(),
    onDisconnect: jest.fn(),
    onRetry: jest.fn(),
  };
  render(
    <GoogleCalendarPanel
      status={notConnected}
      isLoading={false}
      loadFailed={false}
      returned={null}
      busy={null}
      outcome={null}
      {...handlers}
      {...props}
    />,
  );
  return handlers;
}

const button = (name: RegExp | string) => screen.getByRole("button", { name });

describe("GoogleCalendarPanel: loading and failing", () => {
  it("says it is checking while the status loads", () => {
    setup({ status: undefined, isLoading: true });
    expect(screen.getByRole("status")).toHaveTextContent(
      "Checking Google Calendar",
    );
  });

  it("offers a retry when the status could not be read", async () => {
    const { onRetry } = setup({ status: undefined, loadFailed: true });
    expect(
      screen.getByText("We could not check Google Calendar"),
    ).toBeInTheDocument();
    await userEvent.click(button("Try again"));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("offline, says it needs a connection instead of showing an error with a pointless retry", () => {
    setup({ status: undefined, loadFailed: true, offline: true });

    expect(
      screen.getByText("You're offline. Google Calendar needs a connection."),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("We could not check Google Calendar"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Try again" }),
    ).not.toBeInTheDocument();
  });

  it("offline but with a status already known, still shows the status (the offline note is only for a failed check)", () => {
    setup({ status: connected, offline: true });

    expect(screen.queryByText(/needs a connection/)).not.toBeInTheDocument();
  });
});

describe("GoogleCalendarPanel: not connected", () => {
  it("offers only Connect, and says what the person is allowing", async () => {
    const { onConnect } = setup();

    expect(
      screen.queryByRole("button", { name: /Sync/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/allow EventSphere to add events/)).toBeVisible();
    await userEvent.click(button("Connect Google Calendar"));
    expect(onConnect).toHaveBeenCalledTimes(1);
  });
});

describe("GoogleCalendarPanel: connected", () => {
  it("shows the Google account", () => {
    setup({ status: connected });
    expect(screen.getByText("riya@gmail.com")).toBeInTheDocument();
  });

  it("syncs and removes events on request", async () => {
    const { onSync, onRemove } = setup({ status: connected });

    await userEvent.click(button("Sync to Google Calendar"));
    await userEvent.click(button("Remove events from calendar"));

    expect(onSync).toHaveBeenCalledTimes(1);
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it("asks before disconnecting, and says the events stay in Google", async () => {
    const { onDisconnect } = setup({ status: connected });

    await userEvent.click(button("Disconnect"));
    expect(onDisconnect).not.toHaveBeenCalled();
    expect(
      screen.getByText(/Events already in your calendar stay/),
    ).toBeVisible();

    await userEvent.click(
      screen.getAllByRole("button", { name: "Disconnect" })[0],
    );
    expect(onDisconnect).toHaveBeenCalledTimes(1);
  });

  it("lets the person change their mind about disconnecting", async () => {
    const { onDisconnect } = setup({ status: connected });

    await userEvent.click(button("Disconnect"));
    await userEvent.click(button("Cancel"));

    expect(onDisconnect).not.toHaveBeenCalled();
    expect(button("Disconnect")).toBeInTheDocument();
  });

  it("pauses every button while one action is running and shows it is busy", () => {
    setup({ status: connected, busy: "sync" });

    expect(button(/Syncing/)).toBeDisabled();
    expect(button(/Syncing/)).toHaveAttribute("aria-busy", "true");
    expect(button("Remove events from calendar")).toBeDisabled();
    expect(button("Disconnect")).toBeDisabled();
  });
});

describe("GoogleCalendarPanel: needs a reconnect", () => {
  it("offers Reconnect instead of Sync, and keeps Disconnect", async () => {
    const { onConnect } = setup({ status: needsReconnect });

    expect(screen.getByText("Connect Google Calendar again")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: /Sync to Google/ }),
    ).not.toBeInTheDocument();
    expect(button("Disconnect")).toBeInTheDocument();
    await userEvent.click(button("Reconnect Google Calendar"));
    expect(onConnect).toHaveBeenCalledTimes(1);
  });
});

describe("GoogleCalendarPanel: messages", () => {
  it("tells what a sync did", () => {
    setup({
      status: connected,
      outcome: {
        kind: "sync",
        result: { created: 2, updated: 1, removed: 0, failed: 0 },
      },
    });
    expect(
      screen.getByText("Synced: 2 added, 1 updated, 0 removed."),
    ).toBeVisible();
  });

  it("warns about sessions Google refused, so the person can retry", () => {
    setup({
      status: connected,
      outcome: {
        kind: "sync",
        result: { created: 1, updated: 0, removed: 0, failed: 2 },
      },
    });
    expect(screen.getByText(/2 sessions could not be synced/)).toBeVisible();
  });

  it("tells what a removal did, in the singular too", () => {
    setup({
      status: connected,
      outcome: { kind: "remove", result: { removed: 1, failed: 0 } },
    });
    expect(
      screen.getByText("Removed 1 event from your Google Calendar."),
    ).toBeVisible();
  });

  it("shows the reason an action failed", () => {
    setup({
      status: connected,
      actionError: "Calendar is already being updated",
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Calendar is already being updated",
    );
  });

  it.each([
    ["connected", "Google Calendar connected."],
    ["denied", "Nothing was connected"],
    ["no_calendar_access", "Calendar access was not allowed"],
    ["failed", "We could not connect Google Calendar"],
  ] as const)("explains the way back from Google: %s", (returned, text) => {
    setup({ returned });
    expect(screen.getByText(text)).toBeVisible();
  });
});
