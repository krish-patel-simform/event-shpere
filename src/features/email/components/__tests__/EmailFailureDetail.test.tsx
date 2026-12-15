/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { deadLetterDetail } from "../../__fixtures__/email-dead-letter";
import { emailDeadLetterApiService } from "../../api/email-dead-letter-api.service";
import type { EmailDeadLetterDetailDto } from "../../schemas/email-dead-letter.schemas";
import { EmailFailureDetail } from "../EmailFailureDetail";

// Only the API layer and the router are replaced: the hooks, the cache and the screens are real.
jest.mock("../../api/email-dead-letter-api.service", () => ({
  emailDeadLetterApiService: {
    get: jest.fn(),
    retry: jest.fn(),
    discard: jest.fn(),
  },
}));
const mockPush = jest.fn();
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));
const api = jest.mocked(emailDeadLetterApiService);

const JOB_ID = "dead-42";
// Fixed far from "now", so a test never depends on the day it runs.
const EXPIRED = "2020-01-01T00:00:00.000Z";
const STILL_VALID = "2999-01-01T00:00:00.000Z";

function serve(overrides: Partial<EmailDeadLetterDetailDto> = {}) {
  api.get.mockResolvedValue({
    ...deadLetterDetail,
    linkExpiresAt: STILL_VALID,
    ...overrides,
  });
  api.retry.mockResolvedValue({ id: JOB_ID, status: "retrying" });
  api.discard.mockResolvedValue(undefined);
}

function renderDetail() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <EmailFailureDetail jobId={JOB_ID} />
    </QueryClientProvider>,
  );
}

beforeEach(() => jest.resetAllMocks());

describe("EmailFailureDetail: loading and errors", () => {
  it("shows a skeleton while the email loads", async () => {
    serve();

    renderDetail();

    expect(
      screen.getByRole("status", { name: "Loading failed email" }),
    ).toBeVisible();
    await screen.findByRole("button", { name: "Retry sending" });
  });

  it("says the email is no longer in the queue on a 404", async () => {
    api.get.mockRejectedValue(new ApiError(404, "NOT_FOUND", "Not found"));

    renderDetail();

    expect(
      await screen.findByText("This email is no longer in the queue"),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Back to email failures" }),
    ).toHaveAttribute("href", "/admin/email-failures");
    expect(
      screen.queryByRole("button", { name: "Retry sending" }),
    ).not.toBeInTheDocument();
  });

  it("shows other errors with Try again", async () => {
    api.get.mockRejectedValueOnce(
      new ApiError(500, "INTERNAL_ERROR", "Something went wrong"),
    );
    serve();
    const user = userEvent.setup();

    renderDetail();
    expect(
      await screen.findByText("We couldn't load this email"),
    ).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByRole("button", { name: "Retry sending" }),
    ).toBeVisible();
  });
});

describe("EmailFailureDetail: what it shows", () => {
  it("shows the email, the masked recipient, the reason and the attempts", async () => {
    serve();

    renderDetail();

    await screen.findByRole("button", { name: "Retry sending" });
    expect(screen.getAllByText("Account setup").length).toBeGreaterThan(0);
    expect(screen.getAllByText("o***@acme.test").length).toBeGreaterThan(0);
    expect(
      screen.getByText("Resend failed (rate_limit_exceeded, HTTP 429)"),
    ).toBeVisible();
    expect(screen.getByText("3 (3 automatic)")).toBeVisible();
    expect(screen.getByText("Olga")).toBeVisible();
  });

  it("says when an email was already retried by hand", async () => {
    serve({ attempts: 4 });

    renderDetail();

    expect(
      await screen.findByText("4 (3 automatic, then by hand)"),
    ).toBeVisible();
  });

  it("shows no warning while the link still works", async () => {
    serve({ linkExpiresAt: STILL_VALID });

    renderDetail();

    await screen.findByRole("button", { name: "Retry sending" });
    expect(
      screen.queryByText("The link in this email has expired"),
    ).not.toBeInTheDocument();
  });

  it("warns that the link has expired, and points to the Users page", async () => {
    serve({ linkExpiresAt: EXPIRED });

    renderDetail();

    expect(
      await screen.findByText("The link in this email has expired"),
    ).toBeVisible();
    expect(screen.getByText("Expired")).toBeVisible();
    expect(screen.getByRole("link", { name: "Users page" })).toHaveAttribute(
      "href",
      "/admin/users",
    );
  });

  it("says 'No deadline' for an email without a known link deadline", async () => {
    serve({ type: "cms-access", linkExpiresAt: null });

    renderDetail();

    expect(await screen.findByText("No deadline")).toBeVisible();
    expect(screen.getAllByText("Content access").length).toBeGreaterThan(0);
  });
});

describe("EmailFailureDetail: retry", () => {
  it("retries the email, then says it was sent back to the queue", async () => {
    serve();
    const user = userEvent.setup();

    renderDetail();
    await user.click(
      await screen.findByRole("button", { name: "Retry sending" }),
    );

    expect(api.retry).toHaveBeenCalledWith(JOB_ID);
    expect(
      await screen.findByText("The email was sent back to the queue"),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Back to email failures" }),
    ).toHaveAttribute("href", "/admin/email-failures");
  });

  it("does not ask for the email again after the retry: it has left the queue", async () => {
    serve();
    const user = userEvent.setup();

    renderDetail();
    await user.click(
      await screen.findByRole("button", { name: "Retry sending" }),
    );
    await screen.findByText("The email was sent back to the queue");

    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("shows why the retry failed and lets the admin try again", async () => {
    serve();
    api.retry.mockRejectedValueOnce(
      new ApiError(
        404,
        "NOT_FOUND",
        "This email is not in the dead letter queue",
      ),
    );
    const user = userEvent.setup();

    renderDetail();
    await user.click(
      await screen.findByRole("button", { name: "Retry sending" }),
    );

    expect(
      await screen.findByText("We couldn't retry this email"),
    ).toBeVisible();
    expect(
      screen.getByText("This email is not in the dead letter queue"),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Retry sending" })).toBeEnabled();
  });

  it("shows a pending state and cannot be pressed twice while it runs", async () => {
    serve();
    let finish!: () => void;
    api.retry.mockReturnValue(
      new Promise((resolve) => {
        finish = () => resolve({ id: JOB_ID, status: "retrying" });
      }),
    );
    const user = userEvent.setup();

    renderDetail();
    await user.click(
      await screen.findByRole("button", { name: "Retry sending" }),
    );

    const pending = await screen.findByRole("button", { name: /Retrying/ });
    expect(pending).toBeDisabled();
    finish();
    await screen.findByText("The email was sent back to the queue");
    expect(api.retry).toHaveBeenCalledTimes(1);
  });
});

describe("EmailFailureDetail: discard", () => {
  it("asks first, and cancelling discards nothing", async () => {
    serve();
    const user = userEvent.setup();

    renderDetail();
    await user.click(
      await screen.findByRole("button", { name: "Discard email" }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Discard this email?")).toBeVisible();

    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(api.discard).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });

  it("discards the email and goes back to the list", async () => {
    serve();
    const user = userEvent.setup();

    renderDetail();
    await user.click(
      await screen.findByRole("button", { name: "Discard email" }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: "Discard email" }),
    );

    await waitFor(() => expect(api.discard).toHaveBeenCalledWith(JOB_ID));
    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith("/admin/email-failures"),
    );
  });

  it("keeps the dialog open and shows why when the discard fails", async () => {
    serve();
    api.discard.mockRejectedValueOnce(
      new ApiError(500, "INTERNAL_ERROR", "Something went wrong"),
    );
    const user = userEvent.setup();

    renderDetail();
    await user.click(
      await screen.findByRole("button", { name: "Discard email" }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: "Discard email" }),
    );

    expect(
      await within(dialog).findByText("We couldn't discard this email"),
    ).toBeVisible();
    expect(within(dialog).getByText("Something went wrong")).toBeVisible();
    expect(mockPush).not.toHaveBeenCalled();
  });
});
