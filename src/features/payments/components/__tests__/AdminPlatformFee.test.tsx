/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/src/core/api-client/base-api.service";
import {
  currentFee,
  FULL_HISTORY,
  longHistory,
  NO_FEE_YET,
  ONLY_CURRENT,
  pageOfFees,
  scheduledFee,
} from "../../__fixtures__/platform-fees";
import { paymentApiService } from "../../api/payment-api.service";
import type { PlatformFeeDto } from "../../schemas/platform-fee.schemas";
import { AdminPlatformFee } from "../AdminPlatformFee";

// Only the API layer is replaced: the hooks, the cache and the screens are the real ones.
jest.mock("../../api/payment-api.service", () => ({
  paymentApiService: {
    listPlatformFees: jest.fn(),
    createPlatformFee: jest.fn(),
    cancelScheduledPlatformFee: jest.fn(),
  },
}));
const api = jest.mocked(paymentApiService);

/** The server: answers each request with the page of `history` that was asked for. */
function serve(history: readonly PlatformFeeDto[]) {
  api.listPlatformFees.mockImplementation((query) =>
    Promise.resolve(pageOfFees(history, query)),
  );
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <AdminPlatformFee />
    </QueryClientProvider>,
  );
}

const amountBox = () => screen.getByLabelText(/fee amount/i);
const reviewButton = () =>
  screen.getByRole("button", { name: "Review change" });
const dialog = () => screen.getByRole("dialog");

/** Types an amount into the form and opens the confirmation. */
async function review(
  user: ReturnType<typeof userEvent.setup>,
  amount: string,
) {
  await user.type(amountBox(), amount);
  await waitFor(() => expect(reviewButton()).toBeEnabled());
  await user.click(reviewButton());
}

beforeEach(() => {
  jest.resetAllMocks();
  serve(FULL_HISTORY);
});

describe("loading and failing", () => {
  it("shows a skeleton until the fees arrive, and no figures or form", () => {
    api.listPlatformFees.mockReturnValue(new Promise(() => {}));

    renderPage();

    expect(
      screen.getByRole("status", { name: "Loading the platform fee" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Current fee")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/fee amount/i)).not.toBeInTheDocument();
  });

  it("says what failed and loads again on Try again", async () => {
    const user = userEvent.setup();
    api.listPlatformFees.mockRejectedValueOnce(
      new ApiError(500, "INTERNAL_ERROR", "Something went wrong on our side"),
    );
    renderPage();

    expect(
      await screen.findByText("We couldn't load the platform fee"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Something went wrong on our side"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Fee history")).toBeInTheDocument();
    expect(
      screen.queryByText("We couldn't load the platform fee"),
    ).not.toBeInTheDocument();
  });
});

describe("what the admin sees", () => {
  it("shows the fee in force and the scheduled change, with no sample figure for fees collected", async () => {
    renderPage();

    expect(
      await screen.findByText("per event ticket · since 1 Sept 2026"),
    ).toBeInTheDocument();
    // The banner and the figure both say the scheduled change.
    expect(
      screen.getByText(/Fee change scheduled: \$60 from/),
    ).toBeInTheDocument();
    expect(screen.getByText(/· scheduled$/)).toBeInTheDocument();
    expect(screen.queryByText("Fees collected this month")).toBeNull();
    expect(screen.queryByText("Static")).toBeNull();
  });

  it("lists every change newest first, with its status and who set it", async () => {
    renderPage();
    const table = await screen.findByRole("table");

    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(4);
    expect(within(rows[0]).getByText("$60.00")).toBeInTheDocument();
    expect(within(rows[0]).getByText("Scheduled")).toBeInTheDocument();
    expect(within(rows[1]).getByText("$50.00")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Current")).toBeInTheDocument();
    expect(within(rows[2]).getByText("Past")).toBeInTheDocument();
    // The admin who set the oldest row was deleted.
    expect(within(rows[3]).getByText("$0.00")).toBeInTheDocument();
    expect(within(rows[3]).getByText("—")).toBeInTheDocument();
    expect(screen.getByText("Showing 1–4 of 4")).toBeInTheDocument();
  });

  describe("paging the history", () => {
    // 2 + 12 = 14 changes, newest first; five rows a page to start with.
    const rowsOfTable = () =>
      within(screen.getByRole("table")).getAllByRole("row").slice(1);

    it("shows five changes at a time, with the total, and moves between pages", async () => {
      const user = userEvent.setup();
      serve(longHistory(12));
      renderPage();
      await screen.findByRole("table");

      expect(rowsOfTable()).toHaveLength(5);
      expect(screen.getByText("Showing 1–5 of 14")).toBeInTheDocument();
      expect(within(rowsOfTable()[0]).getByText("$60.00")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();

      await user.click(screen.getByRole("button", { name: "Next" }));
      expect(screen.getByText("Showing 6–10 of 14")).toBeInTheDocument();
      // Row 6 is the 4th replaced fee: $12.00 is the newest of them, so $9.00 is the 4th.
      expect(within(rowsOfTable()[0]).getByText("$9.00")).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Page 3" }));
      expect(screen.getByText("Showing 11–14 of 14")).toBeInTheDocument();
      expect(rowsOfTable()).toHaveLength(4);
      expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    });

    it("changes how many rows a page holds and goes back to the first page", async () => {
      const user = userEvent.setup();
      serve(longHistory(12));
      renderPage();
      await screen.findByRole("table");
      await user.click(screen.getByRole("button", { name: "Page 2" }));

      await user.selectOptions(screen.getByLabelText("Rows per page"), "10");

      expect(rowsOfTable()).toHaveLength(10);
      expect(screen.getByText("Showing 1–10 of 14")).toBeInTheDocument();
    });

    it("keeps Cancel change working on the first page", async () => {
      const user = userEvent.setup();
      serve(longHistory(12));
      renderPage();
      await screen.findByRole("table");

      await user.click(screen.getByRole("button", { name: /^Cancel change/ }));

      expect(
        within(screen.getByRole("dialog")).getByText(
          "Cancel the scheduled change?",
        ),
      ).toBeInTheDocument();
    });

    it("asks the server for each page, and for the size picked, instead of slicing in the browser", async () => {
      const user = userEvent.setup();
      serve(longHistory(12));
      renderPage();
      await screen.findByRole("table");
      expect(api.listPlatformFees).toHaveBeenLastCalledWith({
        page: 1,
        pageSize: 5,
      });

      await user.click(screen.getByRole("button", { name: "Page 3" }));
      await waitFor(() =>
        expect(api.listPlatformFees).toHaveBeenLastCalledWith({
          page: 3,
          pageSize: 5,
        }),
      );

      await user.selectOptions(screen.getByLabelText("Rows per page"), "25");
      await waitFor(() =>
        expect(api.listPlatformFees).toHaveBeenLastCalledWith({
          page: 1,
          pageSize: 25,
        }),
      );
    });

    it("shows a skeleton for the table, never the previous page's rows, and keeps the summary", async () => {
      const user = userEvent.setup();
      serve(longHistory(12));
      renderPage();
      await screen.findByRole("table");
      // Page 2 never answers.
      api.listPlatformFees.mockReturnValue(new Promise(() => {}));

      await user.click(screen.getByRole("button", { name: "Page 2" }));

      expect(
        await screen.findByRole("status", { name: "Loading the fee history" }),
      ).toBeInTheDocument();
      expect(screen.queryByRole("table")).toBeNull();
      // The figures and the form do not go back to a skeleton.
      expect(screen.getByText("Current fee")).toBeInTheDocument();
      expect(screen.getByLabelText(/fee amount/i)).toBeInTheDocument();
      expect(
        screen.queryByRole("status", { name: "Loading the platform fee" }),
      ).toBeNull();
    });

    it("says a page failed, keeps the summary, and loads that page again on Try again", async () => {
      const user = userEvent.setup();
      serve(longHistory(12));
      renderPage();
      await screen.findByRole("table");
      api.listPlatformFees.mockRejectedValueOnce(
        new ApiError(503, "SERVICE_UNAVAILABLE", "Busy"),
      );

      await user.click(screen.getByRole("button", { name: "Page 2" }));

      expect(
        await screen.findByText("We couldn't load the fee history"),
      ).toBeInTheDocument();
      expect(screen.getByText("Current fee")).toBeInTheDocument();
      serve(longHistory(12));
      await user.click(screen.getByRole("button", { name: "Try again" }));
      expect(await screen.findByRole("table")).toBeInTheDocument();
      expect(screen.getByText("Showing 6–10 of 14")).toBeInTheDocument();
    });

    it("goes to the last page that exists when the page being shown is gone", async () => {
      const user = userEvent.setup();
      // 14 fees on screen (3 pages)...
      serve(longHistory(12));
      renderPage();
      await screen.findByRole("table");
      // ...then the server has only 10 (2 pages): page 3 comes back empty, with the new total.
      serve(longHistory(8));

      await user.click(screen.getByRole("button", { name: "Page 3" }));

      // The screen steps back to the last page that exists instead of showing an empty table.
      expect(await screen.findByText("Showing 6–10 of 10")).toBeInTheDocument();
      expect(screen.getAllByRole("row")).toHaveLength(6);
    });

    it("shows no pager when no fee has been set", async () => {
      serve(NO_FEE_YET);
      renderPage();

      expect(await screen.findByText(/No fee has been set yet/)).toBeVisible();
      expect(
        screen.queryByRole("navigation", { name: "Pagination" }),
      ).toBeNull();
    });
  });

  it("offers Cancel change only on a scheduled row", async () => {
    renderPage();
    await screen.findByRole("table");

    expect(
      screen.getAllByRole("button", { name: /^Cancel change/ }),
    ).toHaveLength(1);
  });

  it("with no scheduled change shows no banner and 'No change scheduled'", async () => {
    serve(ONLY_CURRENT);
    renderPage();

    expect(await screen.findByText("No change scheduled")).toBeInTheDocument();
    expect(screen.queryByText(/Fee change scheduled/)).not.toBeInTheDocument();
    expect(screen.getByText("Showing 1–1 of 1")).toBeInTheDocument();
  });

  it("tells the admin payments are blocked until the first fee is set", async () => {
    serve(NO_FEE_YET);
    renderPage();

    expect(
      await screen.findByText(
        "No platform fee is set, so payments are blocked",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Not set")).toBeInTheDocument();
    expect(screen.getByText(/No fee has been set yet/)).toBeInTheDocument();
  });

  it("says the fee is for event tickets only, never for session seats", async () => {
    renderPage();
    await screen.findByText("How the fee works");

    expect(
      screen.getByText(/A paid session seat has no fee/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/three fees/i)).not.toBeInTheDocument();
  });
});

describe("the amount box", () => {
  it("keeps Review change off and says why for a negative amount", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("Change the fee");

    await user.type(amountBox(), "-20");

    expect(
      await screen.findByText("The fee cannot be negative"),
    ).toBeInTheDocument();
    expect(amountBox()).toHaveAttribute("aria-invalid", "true");
    expect(reviewButton()).toBeDisabled();
  });

  it("says too many decimals, and a fee above the limit", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("Change the fee");

    await user.type(amountBox(), "49.999");
    expect(
      await screen.findByText("Use at most 2 decimals (cents)"),
    ).toBeInTheDocument();

    await user.clear(amountBox());
    await user.type(amountBox(), "5000");
    expect(
      await screen.findByText("The fee cannot be above $1,000"),
    ).toBeInTheDocument();
    expect(reviewButton()).toBeDisabled();
  });

  it("works out the preview of a $1,500 ticket as the admin types, and shows — before that", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("Change the fee");
    const preview = screen.getByText(/Preview · \$1,500 ticket/).parentElement!;

    expect(within(preview).getAllByText("—")).toHaveLength(3);

    await user.type(amountBox(), "60");

    expect(within(preview).getByText("$1,560")).toBeInTheDocument();
    expect(within(preview).getAllByText("$1,500")).toHaveLength(1);
    expect(within(preview).getByText("$60")).toBeInTheDocument();
  });
});

describe("changing the fee", () => {
  it("confirms, then saves a fee that starts now, and reloads the history", async () => {
    const user = userEvent.setup();
    api.createPlatformFee.mockResolvedValue({
      ...currentFee,
      id: "n",
      feeAmount: 5500,
    });
    renderPage();
    await screen.findByText("Change the fee");

    await review(user, "55");

    expect(
      within(dialog()).getByText("Change the fee now?"),
    ).toBeInTheDocument();
    expect(within(dialog()).getByText("$50")).toBeInTheDocument();
    expect(within(dialog()).getByText("$55")).toBeInTheDocument();
    expect(within(dialog()).getByText("Right away")).toBeInTheDocument();
    // Nothing is saved before the admin confirms.
    expect(api.createPlatformFee).not.toHaveBeenCalled();

    await user.click(
      within(dialog()).getByRole("button", { name: "Change fee" }),
    );

    await waitFor(() =>
      expect(api.createPlatformFee).toHaveBeenCalledWith({ feeAmount: 5500 }),
    );
    expect(await screen.findByText("Platform fee changed")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View history" })).toHaveAttribute(
      "href",
      "#fee-history",
    );
    await waitFor(() => expect(api.listPlatformFees).toHaveBeenCalledTimes(2));
    // The form starts empty again.
    expect(amountBox()).toHaveValue("");
  });

  it("goes back from the confirmation without saving", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("Change the fee");

    await review(user, "55");
    await user.click(within(dialog()).getByRole("button", { name: "Back" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.createPlatformFee).not.toHaveBeenCalled();
    expect(amountBox()).toHaveValue("55");
  });

  it("schedules a fee for a date in IST: the body carries the +05:30 time", async () => {
    const user = userEvent.setup();
    api.createPlatformFee.mockResolvedValue({ ...scheduledFee, id: "n" });
    renderPage();
    await screen.findByText("Change the fee");

    await user.type(amountBox(), "60");
    await user.click(screen.getByRole("radio", { name: /On a date/ }));
    fireEvent.change(screen.getByLabelText("Date and time"), {
      target: { value: "2099-06-01T10:00" },
    });
    await waitFor(() => expect(reviewButton()).toBeEnabled());
    await user.click(reviewButton());

    expect(
      within(dialog()).getByText("Schedule this fee change?"),
    ).toBeInTheDocument();
    expect(within(dialog()).getByText(/10:00 IST/)).toBeInTheDocument();

    await user.click(
      within(dialog()).getByRole("button", { name: "Schedule change" }),
    );

    await waitFor(() =>
      expect(api.createPlatformFee).toHaveBeenCalledWith({
        feeAmount: 6000,
        effectiveFrom: "2099-06-01T10:00:00+05:30",
      }),
    );
    expect(await screen.findByText("Fee change scheduled")).toBeInTheDocument();
  });

  it("keeps Review change off for 'On a date' until a future date is picked", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("Change the fee");

    await user.type(amountBox(), "60");
    await user.click(screen.getByRole("radio", { name: /On a date/ }));
    expect(reviewButton()).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Date and time"), {
      target: { value: "2020-01-01T00:00" },
    });
    expect(
      await screen.findByText("The date must be in the future"),
    ).toBeInTheDocument();
    expect(reviewButton()).toBeDisabled();
  });

  it("warns before switching the fee off with 0", async () => {
    const user = userEvent.setup();
    api.createPlatformFee.mockResolvedValue({
      ...currentFee,
      id: "n",
      feeAmount: 0,
    });
    renderPage();
    await screen.findByText("Change the fee");

    await review(user, "0");

    expect(
      within(dialog()).getByText("Switch the platform fee off?"),
    ).toBeInTheDocument();
    expect(
      within(dialog()).getByText(
        "EventSphere will earn nothing on new tickets",
      ),
    ).toBeInTheDocument();

    await user.click(
      within(dialog()).getByRole("button", { name: "Switch fee off" }),
    );

    await waitFor(() =>
      expect(api.createPlatformFee).toHaveBeenCalledWith({ feeAmount: 0 }),
    );
  });

  it("shows the Saving… state while the request runs", async () => {
    const user = userEvent.setup();
    api.createPlatformFee.mockReturnValue(new Promise(() => {}));
    renderPage();
    await screen.findByText("Change the fee");

    await review(user, "55");
    await user.click(
      within(dialog()).getByRole("button", { name: "Change fee" }),
    );

    expect(
      await within(dialog()).findByRole("button", { name: "Saving…" }),
    ).toBeDisabled();
    expect(
      within(dialog()).getByRole("button", { name: "Back" }),
    ).toBeDisabled();
  });

  it("says a fee already starts at that time (409) and closes the confirmation", async () => {
    const user = userEvent.setup();
    api.createPlatformFee.mockRejectedValue(
      new ApiError(
        409,
        "FEE_ALREADY_SCHEDULED",
        "A fee already starts at that time",
      ),
    );
    renderPage();
    await screen.findByText("Change the fee");

    await user.type(amountBox(), "55");
    await user.click(screen.getByRole("radio", { name: /On a date/ }));
    fireEvent.change(screen.getByLabelText("Date and time"), {
      target: { value: "2099-01-01T00:00" },
    });
    await waitFor(() => expect(reviewButton()).toBeEnabled());
    await user.click(reviewButton());
    await user.click(
      within(dialog()).getByRole("button", { name: "Schedule change" }),
    );

    expect(
      await screen.findByText(/A fee change already exists for .*2099/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Cancel the scheduled change first/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // The admin's input is kept so they can pick another time.
    expect(amountBox()).toHaveValue("55");
  });

  it("shows any other failure as a message the admin can read", async () => {
    const user = userEvent.setup();
    api.createPlatformFee.mockRejectedValue(
      new ApiError(500, "INTERNAL_ERROR", "Something went wrong"),
    );
    renderPage();
    await screen.findByText("Change the fee");

    await review(user, "55");
    await user.click(
      within(dialog()).getByRole("button", { name: "Change fee" }),
    );

    expect(
      await screen.findByText("We couldn't save the fee change"),
    ).toBeInTheDocument();
    expect(screen.getByText("Something went wrong")).toBeInTheDocument();
  });

  it("puts a field the server refused under that field", async () => {
    const user = userEvent.setup();
    api.createPlatformFee.mockRejectedValue(
      new ApiError(400, "VALIDATION_ERROR", "Invalid request", {
        feeAmount: ["Fee cannot be above 100000 cents ($1000)"],
      }),
    );
    renderPage();
    await screen.findByText("Change the fee");

    await review(user, "55");
    await user.click(
      within(dialog()).getByRole("button", { name: "Change fee" }),
    );

    expect(
      await screen.findAllByText("Fee cannot be above 100000 cents ($1000)"),
    ).not.toHaveLength(0);
    expect(amountBox()).toHaveAttribute("aria-invalid", "true");
  });

  it("Clear empties the form", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("Change the fee");

    await user.type(amountBox(), "55");
    await user.click(screen.getByRole("button", { name: "Clear" }));

    expect(amountBox()).toHaveValue("");
    expect(reviewButton()).toBeDisabled();
  });
});

describe("cancelling a scheduled change", () => {
  const cancelButton = () =>
    screen.getByRole("button", { name: /^Cancel change/ });

  it("asks first, then cancels that fee and reloads the history", async () => {
    const user = userEvent.setup();
    api.cancelScheduledPlatformFee.mockResolvedValue(undefined);
    renderPage();
    await screen.findByRole("table");

    await user.click(cancelButton());

    expect(
      within(dialog()).getByText("Cancel the scheduled change?"),
    ).toBeInTheDocument();
    expect(within(dialog()).getByText(/will not happen/)).toBeInTheDocument();
    expect(
      within(dialog()).getByText(/The fee stays \$50/),
    ).toBeInTheDocument();
    expect(api.cancelScheduledPlatformFee).not.toHaveBeenCalled();

    await user.click(
      within(dialog()).getByRole("button", { name: "Cancel change" }),
    );

    await waitFor(() =>
      expect(api.cancelScheduledPlatformFee).toHaveBeenCalledWith(
        scheduledFee.id,
      ),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    await waitFor(() => expect(api.listPlatformFees).toHaveBeenCalledTimes(2));
  });

  it("keeps the change when the admin backs out", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole("table");

    await user.click(cancelButton());
    await user.click(
      within(dialog()).getByRole("button", { name: "Keep change" }),
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.cancelScheduledPlatformFee).not.toHaveBeenCalled();
  });

  it("says the change already started (409), offers no second try, and reloads the list", async () => {
    const user = userEvent.setup();
    api.cancelScheduledPlatformFee.mockRejectedValue(
      new ApiError(
        409,
        "FEE_ALREADY_EFFECTIVE",
        "This fee has already started",
      ),
    );
    renderPage();
    await screen.findByRole("table");

    await user.click(cancelButton());
    await user.click(
      within(dialog()).getByRole("button", { name: "Cancel change" }),
    );

    expect(
      await within(dialog()).findByText("This change has already taken effect"),
    ).toBeInTheDocument();
    expect(
      within(dialog()).queryByRole("button", { name: "Cancel change" }),
    ).not.toBeInTheDocument();
    // The corner X and the footer's Close (the footer replaces "Keep change").
    expect(
      within(dialog()).getAllByRole("button", { name: "Close" }),
    ).toHaveLength(2);
    expect(
      within(dialog()).queryByRole("button", { name: "Keep change" }),
    ).not.toBeInTheDocument();
    await waitFor(() => expect(api.listPlatformFees).toHaveBeenCalledTimes(2));
  });

  it("shows another failure and lets the admin try again", async () => {
    const user = userEvent.setup();
    api.cancelScheduledPlatformFee.mockRejectedValue(
      new ApiError(500, "INTERNAL_ERROR", "Something went wrong"),
    );
    renderPage();
    await screen.findByRole("table");

    await user.click(cancelButton());
    await user.click(
      within(dialog()).getByRole("button", { name: "Cancel change" }),
    );

    expect(
      await within(dialog()).findByText("We couldn't cancel this change"),
    ).toBeInTheDocument();
    expect(
      within(dialog()).getByRole("button", { name: "Cancel change" }),
    ).toBeInTheDocument();
  });
});
