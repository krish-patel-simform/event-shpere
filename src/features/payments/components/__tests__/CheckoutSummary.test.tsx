/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { CheckoutSummary } from "../CheckoutSummary";

const payment = {
  itemAmount: 150000,
  platformFeeAmount: 5000,
  totalAmount: 155000,
  currency: "USD",
  event: {
    id: "00000000-0000-4000-8000-0000000000e1",
    slug: "devfest",
    title: "DevFest Gujarat 2027",
  },
  session: null,
};

describe("CheckoutSummary", () => {
  it("shows a session seat under its session, with the event below it", () => {
    render(
      <CheckoutSummary
        payment={{
          ...payment,
          itemAmount: 49900,
          platformFeeAmount: 5000,
          totalAmount: 54900,
          session: {
            id: "00000000-0000-4000-8000-0000000000f1",
            title: "Building offline-first apps",
          },
        }}
      />,
    );

    expect(screen.getByText("Building offline-first apps")).toBeInTheDocument();
    expect(screen.getByText("DevFest Gujarat 2027")).toBeInTheDocument();
    expect(screen.getByText("Session seat")).toBeInTheDocument();
    expect(screen.queryByText("Event ticket")).not.toBeInTheDocument();
    // The SAME platform fee as a ticket carries.
    expect(screen.getByText("Platform fee")).toBeInTheDocument();
    expect(screen.getByText("$499")).toBeInTheDocument();
    expect(screen.getByText("$549")).toBeInTheDocument();
    expect(
      screen.getByText(/seat is booked as soon as the payment is confirmed/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/cancels the session, you get all \$549 back\./),
    ).toBeInTheDocument();
  });

  it("shows the event, where the ticket price and the fee go, and the total", () => {
    render(<CheckoutSummary payment={payment} />);

    expect(screen.getByText("DevFest Gujarat 2027")).toBeInTheDocument();
    expect(screen.getByText("Event ticket")).toBeInTheDocument();
    expect(screen.getByText("Goes to the organiser")).toBeInTheDocument();
    expect(screen.getByText("$1,500")).toBeInTheDocument();
    expect(screen.getByText("Platform fee")).toBeInTheDocument();
    expect(screen.getByText("Kept by EventSphere")).toBeInTheDocument();
    expect(screen.getByText("$50")).toBeInTheDocument();
    expect(screen.getByText("Total")).toBeInTheDocument();
    expect(screen.getByText("Charged in USD")).toBeInTheDocument();
    expect(screen.getByText("$1,550")).toBeInTheDocument();
  });

  it("has no fee line when there is no platform fee", () => {
    render(
      <CheckoutSummary
        payment={{ ...payment, platformFeeAmount: 0, totalAmount: 150000 }}
      />,
    );

    expect(screen.queryByText("Platform fee")).not.toBeInTheDocument();
    expect(screen.getByText("Total")).toBeInTheDocument();
  });

  it("writes dollars and cents for an amount that is not whole", () => {
    render(
      <CheckoutSummary
        payment={{
          ...payment,
          itemAmount: 49950,
          platformFeeAmount: 5000,
          totalAmount: 54950,
        }}
      />,
    );

    expect(screen.getByText("$499.50")).toBeInTheDocument();
    expect(screen.getByText("$549.50")).toBeInTheDocument();
  });

  it("tells the buyer the total comes back if the organiser cancels, and that the code comes after payment", () => {
    render(<CheckoutSummary payment={payment} />);

    expect(
      screen.getByText(
        "If the organiser cancels the event, you get all $1,550 back.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /ticket code is issued as soon as the payment is confirmed/,
      ),
    ).toBeInTheDocument();
  });

  it("shows who is paying only when it is known", () => {
    const { rerender } = render(<CheckoutSummary payment={payment} />);
    expect(screen.queryByText("Paying as")).not.toBeInTheDocument();

    rerender(
      <CheckoutSummary
        payment={payment}
        payer={{ name: "Rahul Sharma", email: "rahul.sharma@example.com" }}
      />,
    );

    expect(screen.getByText("Paying as")).toBeInTheDocument();
    expect(screen.getByText("Rahul Sharma")).toBeInTheDocument();
    expect(screen.getByText("rahul.sharma@example.com")).toBeInTheDocument();
  });
});
