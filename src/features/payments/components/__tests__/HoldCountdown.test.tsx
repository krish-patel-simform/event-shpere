/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { HoldCountdown } from "../HoldCountdown";

const ENDS_AT = "2027-03-13T09:15:00.000Z";

describe("HoldCountdown", () => {
  it("shows the time left as a timer, and the end time in a sentence screen readers can read", () => {
    render(<HoldCountdown secondsLeft={1721} endsAt={ENDS_AT} />);

    expect(screen.getByRole("timer")).toHaveTextContent("28:41");
    expect(screen.getByText(/Your seat is held for/)).toBeInTheDocument();
    expect(
      screen.getByText(/If you have not paid by \d{2}:\d{2} the hold ends/),
    ).toBeInTheDocument();
  });

  it("keeps the calm colour while there is time", () => {
    const { container } = render(
      <HoldCountdown secondsLeft={600} endsAt={ENDS_AT} />,
    );
    expect(container.firstChild).toHaveClass("bg-info-soft");
    expect(container.firstChild).not.toHaveClass("bg-warning-soft");
  });

  it.each([120, 45, 0])(
    "turns to the warning colour at %i seconds",
    (secondsLeft) => {
      const { container } = render(
        <HoldCountdown secondsLeft={secondsLeft} endsAt={ENDS_AT} />,
      );
      expect(container.firstChild).toHaveClass("bg-warning-soft");
    },
  );
});
