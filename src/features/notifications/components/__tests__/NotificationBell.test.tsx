/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { act, render, screen } from "@testing-library/react";
import type { NotificationDto } from "../../schemas/notification.schema";
import { useGetUnreadNotificationCount } from "../../hooks/useGetUnreadNotificationCount";
import { useNotificationsStream } from "../../hooks/useNotificationsStream";
import { NotificationBell } from "../NotificationBell";

jest.mock("../../hooks/useGetUnreadNotificationCount");
jest.mock("../../hooks/useNotificationsStream");
const getCount = jest.mocked(useGetUnreadNotificationCount);
const stream = jest.mocked(useNotificationsStream);

// Each test counts the calls to the stream hook from zero.
beforeEach(() => stream.mockClear());

function givenCount(count: number | undefined) {
  getCount.mockReturnValue({
    data: count === undefined ? undefined : { count },
  } as unknown as ReturnType<typeof useGetUnreadNotificationCount>);
}

const arrived: NotificationDto = {
  id: "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01",
  type: "registration_confirmed",
  title: "You're registered for Cloud Native Day.",
  body: "Your ticket is ready in My tickets.",
  createdAt: "2026-12-17T09:00:00.000Z",
  readAt: null,
  isUrgent: false,
  action: {
    label: "View ticket",
    href: "/my-tickets/8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10",
  },
};

/** What the bell handed to the stream: the function the stream calls for a live notification. */
function liveCallback() {
  const options = stream.mock.calls.at(-1)?.[0];
  if (!options?.onNotification) throw new Error("no popup callback");
  return options.onNotification;
}

describe("NotificationBell: the popup", () => {
  it("shows no popup until a notification arrives", () => {
    givenCount(0);
    render(<NotificationBell />);

    expect(
      screen.queryByRole("region", { name: "New notifications" }),
    ).not.toBeInTheDocument();
  });

  it("shows a popup with the notification's link when one arrives live", () => {
    givenCount(1);
    render(<NotificationBell />);

    act(() => liveCallback()(arrived));

    const popup = screen.getByRole("region", { name: "New notifications" });
    expect(popup).toHaveTextContent("You're registered for Cloud Native Day.");
    expect(screen.getByRole("link", { name: "View ticket" })).toHaveAttribute(
      "href",
      "/my-tickets/8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10",
    );
  });

  it("shows the same notification only once", () => {
    givenCount(1);
    render(<NotificationBell />);

    act(() => liveCallback()(arrived));
    act(() => liveCallback()(arrived));

    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });
});

describe("NotificationBell", () => {
  it("opens the app's one live connection, once", () => {
    givenCount(0);
    render(<NotificationBell />);

    expect(stream).toHaveBeenCalledTimes(1);
  });

  it("links to the notification center", () => {
    givenCount(0);
    render(<NotificationBell />);

    expect(screen.getByRole("link", { name: "Notifications" })).toHaveAttribute(
      "href",
      "/notifications",
    );
  });

  it("shows the number of unread notifications, and says it in the name", () => {
    givenCount(4);
    render(<NotificationBell />);

    expect(
      screen.getByRole("link", { name: "Notifications, 4 unread" }),
    ).toBeInTheDocument();
    expect(screen.getByText("4")).toBeInTheDocument();
  });

  it("shows no badge when nothing is unread", () => {
    givenCount(0);
    render(<NotificationBell />);

    expect(screen.queryByText("0")).not.toBeInTheDocument();
  });

  it("shows no badge while the number loads or when it failed, but the link still works", () => {
    givenCount(undefined);
    render(<NotificationBell />);

    expect(
      screen.getByRole("link", { name: "Notifications" }),
    ).toBeInTheDocument();
  });

  it("caps a long number at 99+", () => {
    givenCount(250);
    render(<NotificationBell />);

    expect(screen.getByText("99+")).toBeInTheDocument();
  });
});
