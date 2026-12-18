/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  NOW,
  registrationConfirmed,
  sessionUpdated,
  urgentAnnouncement,
} from "../../__fixtures__/notifications";
import { useGetNotificationList } from "../../hooks/useGetNotificationList";
import { useGetUnreadNotificationCount } from "../../hooks/useGetUnreadNotificationCount";
import { useMarkAllNotificationsRead } from "../../hooks/useMarkAllNotificationsRead";
import { useMarkNotificationRead } from "../../hooks/useMarkNotificationRead";
import type { NotificationDto } from "../../schemas/notification.schema";
import { Notifications } from "../Notifications";

jest.mock("../../hooks/useGetNotificationList");
jest.mock("../../hooks/useGetUnreadNotificationCount");
jest.mock("../../hooks/useMarkNotificationRead");
jest.mock("../../hooks/useMarkAllNotificationsRead");
// The push card has its own test; here it is only a marker that the page includes it.
jest.mock("../PushNotificationsCard", () => ({
  PushNotificationsCard: () => "Push card (mocked)",
}));

const getList = jest.mocked(useGetNotificationList);
const getCount = jest.mocked(useGetUnreadNotificationCount);
const markReadHook = jest.mocked(useMarkNotificationRead);
const markAllHook = jest.mocked(useMarkAllNotificationsRead);

const markRead = jest.fn();
const markAll = jest.fn();
const refetch = jest.fn();

type ListState = {
  items?: NotificationDto[];
  total?: number;
  pending?: boolean;
  error?: boolean;
};

function givenList({
  items = [],
  total = items.length,
  pending = false,
  error = false,
}: ListState = {}) {
  getList.mockReturnValue({
    isPending: pending,
    isError: error,
    data:
      pending || error
        ? undefined
        : { items, meta: { page: 1, pageSize: 10, total } },
    dataUpdatedAt: Date.parse(NOW),
    refetch,
  } as unknown as ReturnType<typeof useGetNotificationList>);
}

function givenUnread(count: number | undefined) {
  getCount.mockReturnValue({
    data: count === undefined ? undefined : { count },
  } as unknown as ReturnType<typeof useGetUnreadNotificationCount>);
}

beforeEach(() => {
  jest.clearAllMocks();
  givenList({ items: [registrationConfirmed, sessionUpdated], total: 2 });
  givenUnread(1);
  markReadHook.mockReturnValue({
    mutate: markRead,
    isError: false,
  } as unknown as ReturnType<typeof useMarkNotificationRead>);
  markAllHook.mockReturnValue({
    mutate: markAll,
    isError: false,
    isPending: false,
  } as unknown as ReturnType<typeof useMarkAllNotificationsRead>);
});

const renderPage = () => render(<Notifications now={NOW} />);

describe("Notifications states", () => {
  it("shows the skeleton while the first page loads, with no rows", () => {
    givenList({ pending: true });
    renderPage();

    expect(
      screen.getByRole("status", { name: "Loading notifications" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("shows an error with a way to try again", async () => {
    givenList({ error: true });
    renderPage();

    expect(
      screen.getByText("We couldn't load your notifications"),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("says there is nothing yet when the person has no notifications", () => {
    givenList({ items: [] });
    renderPage();

    expect(screen.getByText("No notifications yet")).toBeInTheDocument();
  });

  it("says they are caught up on the Unread tab with nothing unread", async () => {
    renderPage();
    givenList({ items: [] });

    await userEvent.click(screen.getByRole("tab", { name: /Unread/ }));

    expect(screen.getByText("You're all caught up")).toBeInTheDocument();
  });
});

describe("Notifications list", () => {
  it("lists the notifications with their title, body and link", () => {
    renderPage();

    expect(
      screen.getByText("You're registered for Cloud Native Day."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View ticket" })).toHaveAttribute(
      "href",
      "/my-tickets/8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10",
    );
    expect(screen.getByRole("link", { name: "View agenda" })).toHaveAttribute(
      "href",
      "/my-agenda",
    );
  });

  it("marks an unread one with the word Unread, not only a colour", () => {
    renderPage();

    const unreadRow = screen
      .getByText("You're registered for Cloud Native Day.")
      .closest("li") as HTMLElement;
    expect(within(unreadRow).getByText("Unread")).toBeInTheDocument();
    const readRow = screen
      .getByText("A session moved to Hall B.")
      .closest("li") as HTMLElement;
    expect(within(readRow).queryByText("Unread")).not.toBeInTheDocument();
  });

  it("flags an urgent announcement", () => {
    givenList({ items: [urgentAnnouncement] });
    renderPage();

    expect(screen.getByText("Urgent")).toBeInTheDocument();
  });

  it("says how many are unread, from the count and not from the page", () => {
    givenUnread(7);
    renderPage();

    expect(screen.getByRole("status")).toHaveTextContent(
      "7 unread notifications",
    );
  });

  it("says all caught up when none is unread", () => {
    givenUnread(0);
    renderPage();

    expect(screen.getByRole("status")).toHaveTextContent(
      "You're all caught up.",
    );
  });
});

describe("Notifications actions", () => {
  it("marks one notification read by its id", async () => {
    renderPage();

    await userEvent.click(
      screen.getByRole("button", {
        name: "Mark as read: You're registered for Cloud Native Day.",
      }),
    );

    expect(markRead).toHaveBeenCalledWith(registrationConfirmed.id);
  });

  it("marks everything read", async () => {
    renderPage();

    await userEvent.click(
      screen.getByRole("button", { name: /Mark all as read/ }),
    );

    expect(markAll).toHaveBeenCalledTimes(1);
  });

  it("turns Mark all as read off when nothing is unread", () => {
    givenUnread(0);
    renderPage();

    expect(
      screen.getByRole("button", { name: /Mark all as read/ }),
    ).toBeDisabled();
  });

  it("says so when a change could not be saved", () => {
    markReadHook.mockReturnValue({
      mutate: markRead,
      isError: true,
    } as unknown as ReturnType<typeof useMarkNotificationRead>);
    renderPage();

    expect(
      screen.getByText("We couldn't update your notifications"),
    ).toBeInTheDocument();
  });
});

describe("Notifications tabs and pages", () => {
  it("asks for the first page of everything at the start", () => {
    renderPage();

    expect(getList).toHaveBeenLastCalledWith({
      filter: "all",
      page: 1,
      pageSize: 10,
    });
  });

  it("has a tab per type of notification, and no separate categories", () => {
    renderPage();

    expect(
      screen.getByRole("tab", { name: "Announcement" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: "Poll opened" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("tab")).toHaveLength(2 + 11);
  });

  it("asks for another tab, back on page 1", async () => {
    renderPage();

    await userEvent.click(screen.getByRole("tab", { name: "Announcement" }));

    expect(getList).toHaveBeenLastCalledWith({
      filter: "announcement",
      page: 1,
      pageSize: 10,
    });
  });

  it("asks for the next page, and starts again at page 1 when the page size changes", async () => {
    givenList({ items: [registrationConfirmed], total: 30 });
    renderPage();

    await userEvent.click(screen.getByRole("button", { name: /Next/ }));
    expect(getList).toHaveBeenLastCalledWith({
      filter: "all",
      page: 2,
      pageSize: 10,
    });

    await userEvent.selectOptions(screen.getByLabelText("Rows per page"), "25");
    expect(getList).toHaveBeenLastCalledWith({
      filter: "all",
      page: 1,
      pageSize: 25,
    });
  });
});

describe("Notifications push card", () => {
  it("shows the push card, and no delivery preferences card (it is not built)", () => {
    renderPage();

    expect(screen.getByText("Push card (mocked)")).toBeInTheDocument();
    expect(screen.queryByText("Delivery preferences")).not.toBeInTheDocument();
  });
});
