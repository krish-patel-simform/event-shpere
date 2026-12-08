/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { calendarApiService } from "../../api/calendar-api.service";
import type { CalendarStatusDto } from "../../schemas/calendar.schemas";
import { goToGoogle } from "../../utils/go-to-google";
import { GoogleCalendarSection } from "../GoogleCalendarSection";

jest.mock("../../api/calendar-api.service", () => ({
  calendarApiService: {
    getStatus: jest.fn(),
    startConnect: jest.fn(),
    syncAgenda: jest.fn(),
    removeEvents: jest.fn(),
    disconnect: jest.fn(),
  },
}));
// The one jump out of the app: replaced, so no test navigates.
jest.mock("../../utils/go-to-google", () => ({ goToGoogle: jest.fn() }));

let mockSearch = "";
const mockReplace = jest.fn();
jest.mock("next/navigation", () => ({
  usePathname: () => "/my-agenda",
  useRouter: () => ({ replace: mockReplace }),
  useSearchParams: () => new URLSearchParams(mockSearch),
}));
// Only the module's own api service is mocked above; the ApiError class is the real one.
jest.mock("../../../../core/api-client/base-api.service", () => {
  class ApiError extends Error {
    constructor(
      readonly status: number,
      readonly code: string,
      message: string,
    ) {
      super(message);
    }
  }
  return { ApiError, apiRequest: jest.fn() };
});

const api = jest.mocked(calendarApiService);
const go = jest.mocked(goToGoogle);

const connected: CalendarStatusDto = {
  connected: true,
  googleEmail: "riya@gmail.com",
  status: "connected",
  autoSync: false,
  connectedAt: "2026-12-08T10:00:00.000Z",
};

function renderSection() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <GoogleCalendarSection />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockSearch = "";
  api.getStatus.mockResolvedValue({ connected: false });
});

describe("GoogleCalendarSection: connect", () => {
  it("asks the server for Google's address, then goes there", async () => {
    api.startConnect.mockResolvedValue({
      url: "https://accounts.google.com/o/oauth2/v2/auth?x=1",
    });
    renderSection();

    await userEvent.click(
      await screen.findByRole("button", { name: "Connect Google Calendar" }),
    );

    await waitFor(() =>
      expect(go).toHaveBeenCalledWith(
        "https://accounts.google.com/o/oauth2/v2/auth?x=1",
      ),
    );
  });

  it("stays busy while the browser leaves, so a second click cannot start another attempt", async () => {
    api.startConnect.mockResolvedValue({
      url: "https://accounts.google.com/x",
    });
    renderSection();

    await userEvent.click(
      await screen.findByRole("button", { name: "Connect Google Calendar" }),
    );

    expect(
      await screen.findByRole("button", { name: "Connect Google Calendar" }),
    ).toBeDisabled();
  });

  it("shows why connecting could not start", async () => {
    api.startConnect.mockRejectedValue(
      new ApiError(
        503,
        "GOOGLE_NOT_CONFIGURED",
        "Google Calendar is not set up",
      ),
    );
    renderSection();

    await userEvent.click(
      await screen.findByRole("button", { name: "Connect Google Calendar" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Google Calendar is not set up",
    );
    expect(go).not.toHaveBeenCalled();
  });
});

describe("GoogleCalendarSection: sync and remove", () => {
  beforeEach(() => api.getStatus.mockResolvedValue(connected));

  it("syncs and tells what happened", async () => {
    api.syncAgenda.mockResolvedValue({
      created: 3,
      updated: 0,
      removed: 1,
      failed: 0,
    });
    renderSection();

    await userEvent.click(
      await screen.findByRole("button", { name: "Sync to Google Calendar" }),
    );

    expect(
      await screen.findByText("Synced: 3 added, 0 updated, 1 removed."),
    ).toBeVisible();
  });

  it("removes the events and tells how many", async () => {
    api.removeEvents.mockResolvedValue({ removed: 2, failed: 0 });
    renderSection();

    await userEvent.click(
      await screen.findByRole("button", {
        name: "Remove events from calendar",
      }),
    );

    expect(
      await screen.findByText("Removed 2 events from your Google Calendar."),
    ).toBeVisible();
  });

  it("reads the status again when Google no longer accepts the connection", async () => {
    api.syncAgenda.mockRejectedValue(
      new ApiError(409, "GOOGLE_RECONNECT_REQUIRED", "Connect again"),
    );
    renderSection();
    const syncButton = await screen.findByRole("button", {
      name: "Sync to Google Calendar",
    });
    expect(api.getStatus).toHaveBeenCalledTimes(1);

    // From now on the server says needs_reconnect, as it does after a 409 like this one.
    api.getStatus.mockResolvedValue({
      ...connected,
      status: "needs_reconnect",
    });
    await userEvent.click(syncButton);

    expect(
      await screen.findByRole("button", { name: "Reconnect Google Calendar" }),
    ).toBeVisible();
    expect(api.getStatus).toHaveBeenCalledTimes(2);
  });

  it("clears the last result when the next action starts", async () => {
    api.syncAgenda.mockResolvedValue({
      created: 1,
      updated: 0,
      removed: 0,
      failed: 0,
    });
    api.removeEvents.mockResolvedValue({ removed: 1, failed: 0 });
    renderSection();

    await userEvent.click(
      await screen.findByRole("button", { name: "Sync to Google Calendar" }),
    );
    await screen.findByText(/Synced: 1 added/);
    await userEvent.click(
      screen.getByRole("button", { name: "Remove events from calendar" }),
    );

    await screen.findByText(/Removed 1 event from/);
    expect(screen.queryByText(/Synced: 1 added/)).not.toBeInTheDocument();
  });
});

describe("GoogleCalendarSection: disconnect", () => {
  it("disconnects after the confirmation and shows Connect again", async () => {
    api.getStatus.mockResolvedValue(connected);
    api.disconnect.mockResolvedValue(undefined);
    renderSection();

    await userEvent.click(
      await screen.findByRole("button", { name: "Disconnect" }),
    );
    api.getStatus.mockResolvedValue({ connected: false });
    await userEvent.click(
      screen.getAllByRole("button", { name: "Disconnect" })[0],
    );

    expect(api.disconnect).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByRole("button", { name: "Connect Google Calendar" }),
    ).toBeVisible();
  });
});

describe("GoogleCalendarSection: loading and the way back from Google", () => {
  it("offers a retry when the status cannot be read", async () => {
    api.getStatus.mockRejectedValueOnce(new ApiError(500, "UNKNOWN", "boom"));
    renderSection();

    await userEvent.click(
      await screen.findByRole("button", { name: "Try again" }),
    );

    expect(api.getStatus).toHaveBeenCalledTimes(2);
  });

  it("tells the person they are connected when they come back from Google, once", async () => {
    mockSearch = "calendar=connected";
    api.getStatus.mockResolvedValue(connected);
    renderSection();

    expect(await screen.findByText("Google Calendar connected.")).toBeVisible();
    // The parameter is removed from the address so a reload does not repeat the message.
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/my-agenda"));
  });

  it("hides that message as soon as the person does something", async () => {
    mockSearch = "calendar=connected";
    api.getStatus.mockResolvedValue(connected);
    api.syncAgenda.mockResolvedValue({
      created: 0,
      updated: 0,
      removed: 0,
      failed: 0,
    });
    renderSection();
    await screen.findByText("Google Calendar connected.");

    // The buttons appear once the status has been read.
    await userEvent.click(
      await screen.findByRole("button", { name: "Sync to Google Calendar" }),
    );

    await waitFor(() =>
      expect(
        screen.queryByText("Google Calendar connected."),
      ).not.toBeInTheDocument(),
    );
  });
});
