/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { OfflineGuard } from "@/src/core/network/OfflineGuard";
import { calendarApiService } from "../../api/calendar-api.service";
import { useGetCalendarStatus } from "../useGetCalendarStatus";

jest.mock("../../api/calendar-api.service", () => ({
  calendarApiService: { getStatus: jest.fn() },
}));
const getStatus = jest.mocked(calendarApiService.getStatus);

const NETWORK_ERROR = new ApiError(
  0,
  "NETWORK_ERROR",
  "Could not reach the server.",
);

/** A page whose main content is here, with Google Calendar as a side card (like My agenda). */
function AgendaLikePage() {
  const status = useGetCalendarStatus();
  return (
    <div>
      <h1>Your agenda</h1>
      <p>
        {status.isError ? "calendar card: failed" : "calendar card: loading"}
      </p>
    </div>
  );
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <OfflineGuard>
        <AgendaLikePage />
      </OfflineGuard>
    </QueryClientProvider>,
  );
}

const tick = (ms: number) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });

beforeEach(() => {
  jest.useFakeTimers();
  getStatus.mockReset();
  getStatus.mockRejectedValue(NETWORK_ERROR);
});
afterEach(() => {
  jest.useRealTimers();
  onlineManager.setOnline(true);
});

describe("useGetCalendarStatus: a side card that is expected to fail offline", () => {
  it("does not hide the page behind the offline message when only this card cannot load", async () => {
    renderPage();
    await tick(200);

    expect(screen.getByText("calendar card: failed")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Your agenda" })).toBeVisible();
    expect(
      screen.queryByText(/isn't saved on your device/),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Try again" }),
    ).not.toBeInTheDocument();
  });

  it("is asked for ONCE, not again every few seconds for as long as the person stays offline", async () => {
    renderPage();
    await tick(200);
    expect(getStatus).toHaveBeenCalledTimes(1);

    // A long wait: before the fix the guard asked again every few seconds for as long as the person
    // stayed offline, and nothing may ask on a timer now.
    await tick(60 * 60 * 1000);

    expect(getStatus).toHaveBeenCalledTimes(1);
  });

  it("is sent even while the browser says it is offline (it fails at once instead of waiting paused)", async () => {
    onlineManager.setOnline(false);
    renderPage();

    await tick(200);

    expect(getStatus).toHaveBeenCalledTimes(1);
    expect(screen.getByText("calendar card: failed")).toBeVisible();
  });
});
