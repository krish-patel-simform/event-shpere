/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { deadLetterListItem } from "../../__fixtures__/email-dead-letter";
import { emailDeadLetterApiService } from "../../api/email-dead-letter-api.service";
import type { EmailDeadLetterListItemDto } from "../../schemas/email-dead-letter.schemas";
import { AdminEmailFailures } from "../AdminEmailFailures";

// Only the API layer is replaced: the hooks, the cache and the screens are the real ones.
jest.mock("../../api/email-dead-letter-api.service", () => ({
  emailDeadLetterApiService: { list: jest.fn() },
}));
const api = jest.mocked(emailDeadLetterApiService);

const failure = (
  n: number,
  overrides: Partial<EmailDeadLetterListItemDto> = {},
): EmailDeadLetterListItemDto => ({
  ...deadLetterListItem,
  id: `dead-${n}`,
  ...overrides,
});

/** A fake server holding `rows`: pages like the real endpoint. */
function serve(rows: EmailDeadLetterListItemDto[]) {
  api.list.mockImplementation(async ({ page = 1, pageSize }) => ({
    items: rows.slice((page - 1) * pageSize, page * pageSize),
    meta: { page, pageSize, total: rows.length },
  }));
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <AdminEmailFailures />
    </QueryClientProvider>,
  );
}

beforeEach(() => jest.resetAllMocks());

describe("AdminEmailFailures", () => {
  it("shows a skeleton while the first page loads", async () => {
    serve([failure(1)]);

    renderPage();

    expect(
      screen.getByRole("status", { name: "Loading failed emails" }),
    ).toBeVisible();
    await screen.findByRole("link", { name: "Account setup" });
  });

  it("asks for page 1 with 10 per page", async () => {
    serve([failure(1)]);

    renderPage();
    await screen.findByRole("link", { name: "Account setup" });

    expect(api.list).toHaveBeenCalledWith({ page: 1, pageSize: 10 });
  });

  it("shows one row per failed email: type, masked recipient, reason, attempts", async () => {
    serve([
      failure(1),
      failure(2, {
        type: "cms-access",
        recipient: "m***@acme.test",
        reason: "Resend failed (validation_error, HTTP 422)",
        attempts: 4,
      }),
    ]);

    renderPage();

    const setup = await screen.findByRole("link", { name: "Account setup" });
    expect(setup).toHaveAttribute("href", "/admin/email-failures/dead-1");
    expect(screen.getByText("To o***@acme.test")).toBeVisible();
    expect(
      screen.getByText("Resend failed (rate_limit_exceeded, HTTP 429)"),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Content access" }),
    ).toHaveAttribute("href", "/admin/email-failures/dead-2");
    expect(screen.getByText("To m***@acme.test")).toBeVisible();
    expect(screen.getByText("4")).toBeVisible();
  });

  it("says so when nothing has failed", async () => {
    serve([]);

    renderPage();

    expect(await screen.findByText("No failed emails")).toBeVisible();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("shows an error with Try again, and loads the list on a second try", async () => {
    api.list.mockRejectedValueOnce(
      new ApiError(500, "INTERNAL_ERROR", "Something went wrong"),
    );
    serve([failure(1)]);
    const user = userEvent.setup();

    renderPage();
    expect(
      await screen.findByText("We couldn't load the failed emails"),
    ).toBeVisible();
    expect(screen.getByText("Something went wrong")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByRole("link", { name: "Account setup" }),
    ).toBeVisible();
  });

  it("goes to the next page without showing the rows of the previous one", async () => {
    serve(Array.from({ length: 12 }, (_, i) => failure(i + 1)));
    const user = userEvent.setup();

    renderPage();
    await screen.findAllByRole("link", { name: "Account setup" });
    expect(screen.getByText(/Showing 1–10 of 12/)).toBeVisible();

    await user.click(screen.getByRole("button", { name: /next/i }));

    await waitFor(() =>
      expect(api.list).toHaveBeenLastCalledWith({ page: 2, pageSize: 10 }),
    );
    expect(await screen.findByText(/Showing 11–12 of 12/)).toBeVisible();
    expect(screen.getAllByRole("link", { name: "Account setup" })).toHaveLength(
      2,
    );
  });

  it("offers a way back when the page it was on is gone", async () => {
    const rows = Array.from({ length: 11 }, (_, i) => failure(i + 1));
    serve(rows);
    const user = userEvent.setup();

    renderPage();
    await screen.findAllByRole("link", { name: "Account setup" });
    await user.click(screen.getByRole("button", { name: /next/i }));
    await screen.findByText(/Showing 11–11 of 11/);

    // Page 2 is emptied (the last email was retried elsewhere), then the list is read again.
    serve(rows.slice(0, 10));
    await user.click(screen.getByRole("button", { name: "Refresh" }));

    expect(await screen.findByText("No more failed emails")).toBeVisible();
    await user.click(
      screen.getByRole("button", { name: "Back to the first page" }),
    );
    expect(
      (await screen.findAllByRole("link", { name: "Account setup" })).length,
    ).toBe(10);
  });

  it("reads the list again when Refresh is pressed", async () => {
    serve([failure(1)]);
    const user = userEvent.setup();

    renderPage();
    await screen.findByRole("link", { name: "Account setup" });
    expect(api.list).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Refresh" }));

    await waitFor(() => expect(api.list).toHaveBeenCalledTimes(2));
  });
});
