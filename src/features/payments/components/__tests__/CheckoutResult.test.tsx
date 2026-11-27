/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CheckoutResult } from "../CheckoutResult";

const payment = {
  totalAmount: 155000,
  event: {
    id: "00000000-0000-4000-8000-0000000000e1",
    slug: "devfest",
    title: "DevFest Gujarat 2027",
  },
};

function renderResult(
  over: Partial<React.ComponentProps<typeof CheckoutResult>> = {},
) {
  return render(
    <CheckoutResult
      kind="confirming"
      payment={payment}
      myTicketsHref="/my-tickets"
      eventHref="/events/devfest"
      {...over}
    />,
  );
}

describe("CheckoutResult: waiting for the webhook", () => {
  it("says the payment was received and that the buyer need not pay again", () => {
    renderResult();

    expect(
      screen.getByRole("heading", { name: "We received your payment" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/You do not need to pay again/),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/taking longer than usual/),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Check again" }),
    ).not.toBeInTheDocument();
  });

  it("says it is taking longer and offers 'Check again' once the wait is slow", async () => {
    const user = userEvent.setup();
    const onCheckAgain = jest.fn();
    renderResult({ slow: true, onCheckAgain });

    expect(screen.getByText(/taking longer than usual/)).toBeInTheDocument();
    expect(screen.getByText(/Your payment is safe/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Check again" }));

    expect(onCheckAgain).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("link", { name: "Go to My tickets" }),
    ).toHaveAttribute("href", "/my-tickets");
  });

  it("shows that it is checking with Stripe and cannot be pressed twice while it runs", () => {
    renderResult({ slow: true, onCheckAgain: jest.fn(), checkingAgain: true });

    const button = screen.getByRole("button", {
      name: "Checking with Stripe…",
    });
    expect(button).toBeDisabled();
    expect(
      screen.queryByRole("button", { name: "Check again" }),
    ).not.toBeInTheDocument();
  });

  it("shows no 'Check again' without a handler, and never on another screen", () => {
    const { rerender } = renderResult({ slow: true });
    expect(
      screen.queryByRole("button", { name: "Check again" }),
    ).not.toBeInTheDocument();

    rerender(
      <CheckoutResult
        kind="paid"
        payment={payment}
        myTicketsHref="/my-tickets"
        eventHref="/events/devfest"
        slow
        onCheckAgain={jest.fn()}
      />,
    );
    expect(
      screen.queryByText(/taking longer than usual/),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Check again" }),
    ).not.toBeInTheDocument();
  });
});
