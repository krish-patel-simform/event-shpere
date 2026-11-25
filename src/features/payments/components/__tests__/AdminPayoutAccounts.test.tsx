/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { paymentApiService } from "../../api/payment-api.service";
import type { AdminPayoutAccountDto } from "../../schemas/stripe-payout-account.schema";
import { AdminPayoutAccounts } from "../AdminPayoutAccounts";

jest.mock("../../api/payment-api.service", () => ({
  paymentApiService: { listPayoutAccountsForAdmin: jest.fn() },
}));
const api = jest.mocked(paymentApiService);

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const row = (
  n: number,
  over: Partial<AdminPayoutAccountDto> = {},
): AdminPayoutAccountDto => ({
  organizerId: id(n),
  stripeAccountId: `acct_1Q•••${String(n).padStart(4, "0")}`,
  detailsSubmitted: true,
  transfersEnabled: true,
  payoutsEnabled: true,
  disabledReason: null,
  disconnectedAt: null,
  organizationName: `Organizer ${n}`,
  ownerName: `Owner ${n}`,
  email: `owner${n}@example.com`,
  ...over,
});

const notStarted = (n: number) =>
  row(n, {
    stripeAccountId: null,
    detailsSubmitted: false,
    transfersEnabled: false,
    payoutsEnabled: false,
  });

// 7 active, 2 restricted, 1 not ready, 1 verifying, 1 not started, 1 disconnected = 13.
const accounts: AdminPayoutAccountDto[] = [
  ...[1, 2, 3, 4, 5, 6, 7].map((n) => row(n)),
  row(8, {
    transfersEnabled: false,
    payoutsEnabled: false,
    disabledReason: "requirements_past_due",
  }),
  row(9, {
    transfersEnabled: false,
    payoutsEnabled: false,
    disabledReason: "rejected_other",
  }),
  row(10, {
    detailsSubmitted: false,
    transfersEnabled: false,
    payoutsEnabled: false,
  }),
  row(11, { transfersEnabled: false, payoutsEnabled: false }),
  notStarted(12),
  row(13, { disconnectedAt: "2026-03-01T00:00:00.000Z" }),
];

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <AdminPayoutAccounts />
    </QueryClientProvider>,
  );
}

const panel = () => screen.getByRole("tabpanel");
const bodyRows = () => within(panel()).getAllByRole("row").slice(1);
const tab = (name: string) =>
  screen.getByRole("tab", { name: new RegExp(`^${name}`) });

beforeEach(() => {
  jest.resetAllMocks();
  api.listPayoutAccountsForAdmin.mockResolvedValue(accounts);
});

describe("AdminPayoutAccounts: loading and failing", () => {
  it("shows a skeleton while loading, announced to screen readers", () => {
    renderPage();

    expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText("Loading payout accounts")).toBeInTheDocument();
  });

  it("shows an error with a way to try again, and loads again", async () => {
    api.listPayoutAccountsForAdmin.mockRejectedValueOnce(
      new ApiError(500, "INTERNAL", "boom"),
    );
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("tabpanel")).toBeInTheDocument();
    expect(api.listPayoutAccountsForAdmin).toHaveBeenCalledTimes(2);
  });

  it("says so when there are no verified organizers", async () => {
    api.listPayoutAccountsForAdmin.mockResolvedValue([]);
    renderPage();

    expect(
      await screen.findByText("No verified organizers yet"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
  });

  it("no longer says it shows sample data", async () => {
    renderPage();

    await screen.findByRole("tabpanel");
    expect(screen.queryByText("Sample data")).not.toBeInTheDocument();
    expect(screen.queryByText("Static")).not.toBeInTheDocument();
  });
});

describe("AdminPayoutAccounts: the list", () => {
  it("shows the three figures worked out from the accounts", async () => {
    renderPage();
    await screen.findByRole("tabpanel");

    const figure = (label: string) => screen.getByText(label).closest("div")!;
    expect(
      within(figure("Ready to take payments")).getByText("7"),
    ).toBeInTheDocument();
    expect(
      within(figure("Ready to take payments")).getByText(
        "of 13 approved organizers",
      ),
    ).toBeInTheDocument();
    expect(
      within(figure("Restricted by Stripe")).getByText("2"),
    ).toBeInTheDocument();
    expect(
      within(figure("Still setting up")).getByText("3"),
    ).toBeInTheDocument();
  });

  it("shows a count on every tab, with the setting-up group together", async () => {
    renderPage();
    await screen.findByRole("tabpanel");

    expect(tab("All")).toHaveTextContent("13");
    expect(tab("Active")).toHaveTextContent("7");
    expect(tab("Restricted")).toHaveTextContent("2");
    expect(tab("Setting up")).toHaveTextContent("3");
    expect(tab("Disconnected")).toHaveTextContent("1");
  });

  it("starts on All with the first 5 rows and 'Showing 1–5 of 13'", async () => {
    renderPage();
    await screen.findByRole("tabpanel");

    expect(tab("All")).toHaveAttribute("aria-selected", "true");
    expect(bodyRows()).toHaveLength(5);
    expect(screen.getByText("Showing 1–5 of 13")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
  });

  it("shows the organization, owner, email and masked account id", async () => {
    renderPage();
    await screen.findByRole("tabpanel");
    const [first] = bodyRows();

    expect(
      within(first).getByText("Organizer 1", { selector: "div" }),
    ).toBeInTheDocument();
    expect(
      within(first).getByText("Owner 1 · owner1@example.com"),
    ).toBeInTheDocument();
    expect(within(first).getByText("acct_1Q•••0001")).toBeInTheDocument();
    expect(within(first).getByText("Active")).toBeInTheDocument();
    expect(within(first).getByText("Can take payments")).toBeInTheDocument();
  });

  it("explains a restricted account in words, never the raw code", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole("tabpanel");

    await user.click(tab("Restricted"));

    expect(bodyRows()).toHaveLength(2);
    expect(screen.getByText(/missing information/)).toBeInTheDocument();
    expect(screen.getByText(/could not approve/)).toBeInTheDocument();
    expect(screen.queryByText(/requirements_past_due/)).not.toBeInTheDocument();
    expect(screen.queryByText(/rejected_other/)).not.toBeInTheDocument();
  });

  it("shows a disconnected account as Disconnected, never Active", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole("tabpanel");

    await user.click(tab("Disconnected"));

    const [only] = bodyRows();
    expect(within(only).getByText("Disconnected")).toBeInTheDocument();
    expect(within(only).queryByText("Active")).not.toBeInTheDocument();
    expect(within(only).getByText("Payments paused")).toBeInTheDocument();
  });

  it("puts not ready, being verified and not started under Setting up, each with its own badge", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole("tabpanel");

    await user.click(tab("Setting up"));

    expect(bodyRows()).toHaveLength(3);
    expect(within(panel()).getByText("Not ready")).toBeInTheDocument();
    expect(within(panel()).getByText("Being verified")).toBeInTheDocument();
    expect(within(panel()).getByText("Not started")).toBeInTheDocument();
  });

  it("links each row to the organizer's page", async () => {
    renderPage();
    await screen.findByRole("tabpanel");

    const link = within(bodyRows()[0]).getByRole("link", {
      name: /View organizer/,
    });
    expect(link).toHaveAttribute(
      "href",
      "/admin/organizers/00000000-0000-4000-8000-000000000001",
    );
  });

  it("pages through the list, and a tab change goes back to the first page", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole("tabpanel");

    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Showing 6–10 of 13")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Showing 11–13 of 13")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();

    await user.click(tab("Active"));
    expect(screen.getByText("Showing 1–5 of 7")).toBeInTheDocument();
  });

  it("explains how the status is decided and that the admin cannot change it", async () => {
    renderPage();
    await screen.findByRole("tabpanel");

    expect(
      screen.getByText(/The admin cannot change an account here/),
    ).toBeInTheDocument();
  });
});
