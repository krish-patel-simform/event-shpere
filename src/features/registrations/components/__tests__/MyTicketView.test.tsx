/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { registrationApiService } from "../../api/registration-api.service";
import type { MyTicketDto } from "../../schemas/registrations.schemas";
import { MyTicketView } from "../MyTicketView";

// jsdom cannot draw on a canvas, so the QR is replaced by a canvas that records what it was asked
// to draw. What the QR holds is what the door's scanner will read.
jest.mock("qrcode.react", () => ({
  QRCodeCanvas: ({ value, ...rest }: { value: string }) => {
    const React = jest.requireActual<typeof import("react")>("react");
    return React.createElement("canvas", { "data-value": value, ...rest });
  },
}));
jest.mock("../../api/registration-api.service", () => ({
  registrationApiService: { getMyTicket: jest.fn() },
}));
const api = jest.mocked(registrationApiService);

const EVENT_ID = "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10";
const DAY = 24 * 60 * 60 * 1000;
const fromNow = (days: number) =>
  new Date(Date.now() + days * DAY).toISOString();

const ticket = (
  overrides: {
    registration?: Partial<MyTicketDto["registration"]>;
    event?: Partial<MyTicketDto["event"]>;
    bookedSessionCount?: number;
  } = {},
): MyTicketDto => ({
  registration: {
    id: "3c4d5e6f-7a8b-4c9d-8e0f-2a3b4c5d6e7f",
    eventId: EVENT_ID,
    status: "registered",
    ticketCode: "ES7K3Q9PX2",
    amount: 0,
    currency: "USD",
    reason: "free",
    registeredAt: fromNow(-2),
    ...overrides.registration,
  },
  event: {
    id: EVENT_ID,
    slug: "cloud-native-day",
    title: "Cloud Native Day",
    status: "published",
    startAt: fromNow(10),
    endAt: fromNow(11),
    timezone: "Asia/Kolkata",
    registrationClosesAt: fromNow(8),
    venueName: "Hall A",
    venueCity: "Pune",
    ...overrides.event,
  },
  bookedSessionCount: overrides.bookedSessionCount ?? 2,
});

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MyTicketView eventId={EVENT_ID} />
    </QueryClientProvider>,
  );
}

beforeEach(() => jest.resetAllMocks());

describe("MyTicketView", () => {
  it("shows a skeleton while the ticket loads, asking for THIS event's ticket", () => {
    api.getMyTicket.mockReturnValue(new Promise(() => {}));
    renderPage();

    expect(
      screen.getByRole("status", { name: "Loading your ticket" }),
    ).toBeInTheDocument();
    expect(api.getMyTicket).toHaveBeenCalledWith(EVENT_ID);
  });

  it("shows the QR and the code straight away for a live ticket, with no dialog to open", async () => {
    api.getMyTicket.mockResolvedValue(ticket());
    renderPage();

    expect(
      await screen.findByRole("img", { name: "QR code of ticket ES7K3Q9PX2" }),
    ).toHaveAttribute("data-value", "ES7K3Q9PX2");
    expect(screen.getByLabelText("Ticket code ES7K3Q9PX2")).toHaveTextContent(
      "ES7K3Q9PX2",
    );
    expect(
      screen.getByRole("button", { name: "Copy code" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows the event, where it is, the status, and how many sessions are booked", async () => {
    api.getMyTicket.mockResolvedValue(ticket());
    renderPage();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Cloud Native Day",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Hall A, Pune/)).toBeInTheDocument();
    expect(screen.getByText("Registered")).toBeInTheDocument();
    expect(screen.getByText("2 sessions booked")).toBeInTheDocument();
  });

  it("links back to My tickets and to the event", async () => {
    api.getMyTicket.mockResolvedValue(ticket());
    renderPage();

    // The back link is part of the frame (also shown while loading): wait for the ticket itself.
    await screen.findByRole("heading", { level: 1, name: "Cloud Native Day" });
    expect(screen.getByRole("link", { name: "My tickets" })).toHaveAttribute(
      "href",
      "/my-tickets",
    );
    expect(screen.getByRole("link", { name: "View event" })).toHaveAttribute(
      "href",
      "/events/cloud-native-day",
    );
  });

  it("shows no code and no QR for a ticket whose payment is still pending, but a way to pay", async () => {
    api.getMyTicket.mockResolvedValue(
      ticket({
        registration: {
          status: "pending_payment",
          ticketCode: null,
          payment: {
            id: "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d",
            itemAmount: 150_000,
            platformFeeAmount: 5_000,
            totalAmount: 155_000,
            currency: "USD",
            expiresAt: fromNow(0.01),
          },
        },
      }),
    );
    renderPage();

    expect(await screen.findByText("Payment pending")).toBeInTheDocument();
    expect(
      screen.queryByRole("img", { name: /QR code/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Complete payment" }),
    ).toHaveAttribute(
      "href",
      "/events/cloud-native-day/checkout/7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d",
    );
  });

  it("shows no QR for a cancelled registration, and says the code no longer works", async () => {
    api.getMyTicket.mockResolvedValue(
      ticket({ registration: { status: "cancelled" } }),
    );
    renderPage();

    expect(
      await screen.findByText("Registration cancelled"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("img", { name: /QR code/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/ticket code no longer works/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Register again" }),
    ).toBeInTheDocument();
  });

  it("says so, and shows no QR, when the organiser cancelled the event", async () => {
    api.getMyTicket.mockResolvedValue(
      ticket({
        registration: { status: "cancelled" },
        event: { status: "cancelled" },
      }),
    );
    renderPage();

    expect(await screen.findByText("Event cancelled")).toBeInTheDocument();
    expect(
      screen.queryByRole("img", { name: /QR code/ }),
    ).not.toBeInTheDocument();
  });

  it("says there is no such ticket for a 404, without a retry button", async () => {
    api.getMyTicket.mockRejectedValue(
      new ApiError(404, "NOT_FOUND", "Ticket not found"),
    );
    renderPage();

    expect(
      await screen.findByText("We couldn't find this ticket"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Try again" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "My tickets" }),
    ).toBeInTheDocument();
  });

  it("shows an error with a way to try again for any other failure", async () => {
    api.getMyTicket.mockRejectedValue(
      new ApiError(500, "INTERNAL", "Something went wrong"),
    );
    renderPage();

    expect(
      await screen.findByText("We couldn't load your ticket"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
  });
});
