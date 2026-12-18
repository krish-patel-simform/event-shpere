/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { notificationDeadLetterApiService } from "../../api/notification-dead-letter-api.service";
import type { NotificationDeadLetterDto } from "../../schemas/notification-dead-letter.schema";
import { AdminNotificationFailures } from "../AdminNotificationFailures";

// Only the API layer is replaced: the hooks, the cache and the screens are the real ones.
jest.mock("../../api/notification-dead-letter-api.service", () => ({
  notificationDeadLetterApiService: {
    list: jest.fn(),
    retry: jest.fn(),
    discard: jest.fn(),
  },
}));
const api = jest.mocked(notificationDeadLetterApiService);

const failure = (
  n: number,
  overrides: Partial<NotificationDeadLetterDto> = {},
): NotificationDeadLetterDto => ({
  channel: "push",
  notificationId: `7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c${String(n).padStart(4, "0")}`,
  type: "registration_confirmed",
  errorCode: "PUSH_REJECTED",
  attempts: 5,
  failedAt: "2026-12-18T10:00:00.000Z",
  expiresAt: "2026-12-25T10:00:00.000Z",
  ...overrides,
});

/** A fake server holding `rows`: filters and pages like the real endpoint. */
function serve(rows: NotificationDeadLetterDto[]) {
  api.list.mockImplementation(async ({ page = 1, pageSize, channel }) => {
    const matching = rows.filter((row) => !channel || row.channel === channel);
    return {
      items: matching.slice((page - 1) * pageSize, page * pageSize),
      meta: { page, pageSize, total: matching.length },
    };
  });
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <AdminNotificationFailures />
    </QueryClientProvider>,
  );
}

beforeEach(() => jest.resetAllMocks());

describe("AdminNotificationFailures", () => {
  it("shows a skeleton while the first page loads", async () => {
    serve([failure(1)]);

    renderPage();

    expect(
      screen.getByRole("status", { name: "Loading failed notifications" }),
    ).toBeVisible();
    await screen.findByText("Registration confirmed");
  });

  it("asks for page 1 with 10 per page and both channels", async () => {
    serve([failure(1)]);

    renderPage();
    await screen.findByText("Registration confirmed");

    expect(api.list).toHaveBeenCalledWith({
      page: 1,
      pageSize: 10,
      channel: undefined,
    });
  });

  it("shows what failed: type, id, channel, the reason with what to do, and attempts", async () => {
    serve([
      failure(1),
      failure(2, {
        channel: "in_app",
        type: "poll_opened",
        errorCode: "TIMEOUT",
        attempts: 3,
      }),
    ]);

    renderPage();

    expect(await screen.findByText("Registration confirmed")).toBeVisible();
    expect(screen.getByText("Poll opened")).toBeVisible();
    expect(
      screen.getByText("The push service refused the request"),
    ).toBeVisible();
    expect(screen.getByText("The delivery timed out")).toBeVisible();
    expect(screen.getByText(failure(1).notificationId)).toBeVisible();
    // The filter buttons have the same words, so look at the badges in the rows only.
    expect(screen.getByText("Push", { selector: "span" })).toBeVisible();
    expect(screen.getByText("In-app", { selector: "span" })).toBeVisible();
  });

  it("says a deleted notification is deleted instead of leaving the type blank", async () => {
    serve([failure(1, { type: null })]);

    renderPage();

    expect(await screen.findByText("Deleted notification")).toBeVisible();
  });

  it("shows an empty state when nothing failed", async () => {
    serve([]);

    renderPage();

    expect(await screen.findByText("No failed notifications")).toBeVisible();
  });

  it("shows an error with a way to try again when the list cannot load", async () => {
    serve([failure(1)]);
    // The first call fails, the next ones succeed.
    api.list.mockRejectedValueOnce(
      new ApiError(503, "SERVICE_UNAVAILABLE", "Could not reach the server"),
    );

    renderPage();
    expect(
      await screen.findByText("We couldn't load the failed notifications"),
    ).toBeVisible();

    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Registration confirmed")).toBeVisible();
  });

  it("filters by channel and goes back to page 1", async () => {
    serve([failure(1), failure(2, { channel: "in_app", type: "poll_opened" })]);
    renderPage();
    await screen.findByText("Poll opened");

    await userEvent.click(screen.getByRole("button", { name: "Push" }));

    await waitFor(() =>
      expect(api.list).toHaveBeenLastCalledWith({
        page: 1,
        pageSize: 10,
        channel: "push",
      }),
    );
    await waitFor(() =>
      expect(screen.queryByText("Poll opened")).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("button", { name: "Push" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  describe("retry", () => {
    it("queues the retry for that channel and id, then says so", async () => {
      serve([failure(1)]);
      api.retry.mockResolvedValue({
        channel: "push",
        notificationId: failure(1).notificationId,
        status: "retrying",
      });
      renderPage();
      await screen.findByText("Registration confirmed");

      await userEvent.click(screen.getByRole("button", { name: /^Retry/ }));

      expect(api.retry).toHaveBeenCalledWith({
        channel: "push",
        notificationId: failure(1).notificationId,
      });
      expect(
        await screen.findByText("Queued for another attempt"),
      ).toBeVisible();
    });

    it("refreshes the list so a retried row leaves it", async () => {
      const rows = [failure(1)];
      serve(rows);
      api.retry.mockImplementation(async () => {
        rows.length = 0;
        return {
          channel: "push",
          notificationId: failure(1).notificationId,
          status: "retrying",
        };
      });
      renderPage();
      await screen.findByText("Registration confirmed");

      await userEvent.click(screen.getByRole("button", { name: /^Retry/ }));

      expect(await screen.findByText("No failed notifications")).toBeVisible();
    });

    it("shows why a retry was refused and keeps the row (409: notification deleted)", async () => {
      serve([failure(1)]);
      api.retry.mockRejectedValue(
        new ApiError(
          409,
          "NOTIFICATION_NOT_FOUND",
          "This notification no longer exists.",
        ),
      );
      renderPage();
      await screen.findByText("Registration confirmed");

      await userEvent.click(screen.getByRole("button", { name: /^Retry/ }));

      expect(
        await screen.findByText("This notification no longer exists."),
      ).toBeVisible();
      expect(screen.getByText("Registration confirmed")).toBeVisible();
    });
  });

  describe("discard", () => {
    it("asks first, and removes nothing when the admin cancels", async () => {
      serve([failure(1)]);
      renderPage();
      await screen.findByText("Registration confirmed");

      await userEvent.click(screen.getByRole("button", { name: /^Discard/ }));
      const dialog = await screen.findByRole("dialog");
      expect(within(dialog).getByText(/will not be tried again/)).toBeVisible();
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Cancel" }),
      );

      expect(api.discard).not.toHaveBeenCalled();
    });

    it("discards that delivery after the confirmation and says so", async () => {
      serve([failure(1)]);
      api.discard.mockResolvedValue(undefined);
      renderPage();
      await screen.findByText("Registration confirmed");

      await userEvent.click(screen.getByRole("button", { name: /^Discard/ }));
      await userEvent.click(
        within(await screen.findByRole("dialog")).getByRole("button", {
          name: "Discard delivery",
        }),
      );

      expect(api.discard).toHaveBeenCalledWith({
        channel: "push",
        notificationId: failure(1).notificationId,
      });
      expect(await screen.findByText("Delivery discarded")).toBeVisible();
    });

    it("keeps the dialog open with the reason when the discard fails", async () => {
      serve([failure(1)]);
      api.discard.mockRejectedValue(
        new ApiError(503, "SERVICE_UNAVAILABLE", "Redis is down"),
      );
      renderPage();
      await screen.findByText("Registration confirmed");

      await userEvent.click(screen.getByRole("button", { name: /^Discard/ }));
      await userEvent.click(
        within(await screen.findByRole("dialog")).getByRole("button", {
          name: "Discard delivery",
        }),
      );

      expect(await screen.findByText("Redis is down")).toBeVisible();
      expect(screen.getByRole("dialog")).toBeVisible();
    });
  });
});
