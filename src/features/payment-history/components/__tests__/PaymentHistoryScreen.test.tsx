/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useHasPermission } from "@/src/features/auth";
import { meta, paymentLine } from "../../__fixtures__/payment-history";
import { useGetMyPaymentHistory } from "../../hooks/useGetMyPaymentHistory";
import { PaymentHistoryScreen } from "../PaymentHistoryScreen";

jest.mock("@/src/features/auth", () => ({ useHasPermission: jest.fn() }));
jest.mock("../../hooks/useGetMyPaymentHistory", () => ({
  useGetMyPaymentHistory: jest.fn(),
}));
const hasPermission = jest.mocked(useHasPermission);
const useHistory = jest.mocked(useGetMyPaymentHistory);

type HistoryResult = ReturnType<typeof useGetMyPaymentHistory>;

/** Just the parts of a React Query result the screen reads. */
const result = (over: Record<string, unknown>) =>
  ({
    refetch: jest.fn(),
    isFetching: false,
    ...over,
  }) as unknown as HistoryResult;

const ready = (total = 1) =>
  result({
    isPending: false,
    isError: false,
    data: { items: [paymentLine()], meta: meta({ total }) },
  });

/** The query the hook was last asked for. */
const lastQuery = () => useHistory.mock.calls.at(-1)?.[0];

beforeEach(() => {
  jest.clearAllMocks();
  hasPermission.mockReturnValue(false);
  useHistory.mockReturnValue(ready());
});

describe("PaymentHistoryScreen", () => {
  it("asks for the first page of the last 12 months, and shows what comes back", () => {
    render(<PaymentHistoryScreen />);

    expect(lastQuery()).toEqual({
      page: 1,
      pageSize: 10,
      search: undefined,
      activity: "all",
      status: "all",
      item: "all",
      period: "12_months",
      from: undefined,
      to: undefined,
    });
    expect(screen.getByText("Cloud Native Day Bengaluru")).toBeInTheDocument();
    expect(screen.getByText("Showing 1–1 of 1")).toBeInTheDocument();
  });

  it("shows a skeleton while the query is pending and never the previous rows", () => {
    useHistory.mockReturnValue(result({ isPending: true, isError: false }));
    render(<PaymentHistoryScreen />);

    expect(
      screen.getByRole("status", { name: "Loading your payments" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("shows an error and reads again on Try again", async () => {
    const user = userEvent.setup();
    const refetch = jest.fn();
    useHistory.mockReturnValue(
      result({ isPending: false, isError: true, refetch }),
    );
    render(<PaymentHistoryScreen />);

    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("reads the page again on Refresh, and shows it is running", async () => {
    const user = userEvent.setup();
    const refetch = jest.fn();
    useHistory.mockReturnValue(
      result({
        isPending: false,
        isError: false,
        data: { items: [paymentLine()], meta: meta() },
        refetch,
      }),
    );
    const { rerender } = render(<PaymentHistoryScreen />);

    await user.click(screen.getByRole("button", { name: "Refresh" }));
    expect(refetch).toHaveBeenCalledTimes(1);

    useHistory.mockReturnValue(
      result({
        isPending: false,
        isError: false,
        isFetching: true,
        data: { items: [paymentLine()], meta: meta() },
        refetch,
      }),
    );
    rerender(<PaymentHistoryScreen />);
    expect(screen.getByRole("button", { name: "Refreshing…" })).toBeDisabled();
  });

  it("asks for a filter at once and goes back to page 1", async () => {
    const user = userEvent.setup();
    useHistory.mockReturnValue(ready(40));
    render(<PaymentHistoryScreen />);

    await user.click(screen.getByRole("button", { name: "Page 2" }));
    expect(lastQuery()).toMatchObject({ page: 2 });

    await user.selectOptions(screen.getByLabelText("Status"), "failed");
    expect(lastQuery()).toMatchObject({ page: 1, status: "failed" });
  });

  it("goes back to page 1 when the page size changes", async () => {
    const user = userEvent.setup();
    useHistory.mockReturnValue(ready(40));
    render(<PaymentHistoryScreen />);

    await user.click(screen.getByRole("button", { name: "Page 2" }));
    await user.selectOptions(screen.getByLabelText("Rows per page"), "25");

    expect(lastQuery()).toMatchObject({ page: 1, pageSize: 25 });
  });

  it("sends the search only after the person stops typing", async () => {
    jest.useFakeTimers();
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    render(<PaymentHistoryScreen />);

    await user.type(screen.getByLabelText("Search payments"), "hack");
    // The box shows what was typed at once, but no request has the text yet.
    expect(screen.getByLabelText("Search payments")).toHaveValue("hack");
    expect(lastQuery()?.search).toBeUndefined();

    act(() => {
      jest.advanceTimersByTime(300);
    });
    expect(lastQuery()?.search).toBe("hack");
    jest.useRealTimers();
  });

  it("sends the custom dates with the custom period", async () => {
    const user = userEvent.setup();
    render(<PaymentHistoryScreen />);

    await user.selectOptions(screen.getByLabelText("Period"), "custom");
    await user.type(screen.getByLabelText("From"), "2026-11-10");
    await user.type(screen.getByLabelText("To"), "2026-11-20");

    expect(lastQuery()).toMatchObject({
      period: "custom",
      from: "2026-11-10",
      to: "2026-11-20",
    });
  });

  it("words the empty state for a speaker differently", () => {
    hasPermission.mockImplementation((code) => code === "SPEAKER_MANAGE_OWN");
    useHistory.mockReturnValue(
      result({
        isPending: false,
        isError: false,
        data: { items: [], meta: meta({ total: 0 }) },
      }),
    );
    render(<PaymentHistoryScreen />);

    expect(screen.getByText("Nothing to show yet")).toBeInTheDocument();
  });
});
