/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { TicketDialog } from "../TicketDialog";

// jsdom cannot draw on a canvas, so the QR is replaced by a canvas that records what it was asked
// to draw. What the QR holds is what the door's scanner will read.
jest.mock("qrcode.react", () => ({
  QRCodeCanvas: ({
    value,
    level,
    marginSize,
    bgColor,
    fgColor,
    ...rest
  }: {
    value: string;
    level: string;
    marginSize: number;
    bgColor: string;
    fgColor: string;
  }) => {
    const React = jest.requireActual<typeof import("react")>("react");
    return React.createElement("canvas", {
      "data-value": value,
      "data-level": level,
      "data-margin": marginSize,
      "data-bg": bgColor,
      "data-fg": fgColor,
      ...rest,
    });
  },
}));

function renderTicket() {
  return render(
    <TicketDialog
      open
      onClose={jest.fn()}
      eventTitle="Design Systems Summit"
      ticketCode="ES7K3Q9PX2"
    />,
  );
}

describe("TicketDialog", () => {
  it("shows a QR that holds only the ticket code", () => {
    renderTicket();

    const qr = screen.getByRole("img", {
      name: "QR code of ticket ES7K3Q9PX2",
    });
    expect(qr).toHaveAttribute("data-value", "ES7K3Q9PX2");
  });

  it("draws the QR dark on white with a quiet zone, so a scanner can read it in dark mode too", () => {
    renderTicket();

    const qr = screen.getByRole("img", { name: /QR code of ticket/ });
    expect(qr).toHaveAttribute("data-fg", "#000000");
    expect(qr).toHaveAttribute("data-bg", "#ffffff");
    expect(qr).toHaveAttribute("data-margin", "4");
  });

  it("still shows the code in words, for staff who type it", () => {
    renderTicket();

    expect(screen.getByLabelText("Ticket code ES7K3Q9PX2")).toHaveTextContent(
      "ES7K3Q9PX2",
    );
    expect(screen.getByText("Design Systems Summit")).toBeInTheDocument();
  });
});
