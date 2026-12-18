/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { NotificationDto } from "../../schemas/notification.schema";
import { NotificationToasts } from "../NotificationToasts";

const make = (over: Partial<NotificationDto> = {}): NotificationDto => ({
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
  ...over,
});

afterEach(() => jest.useRealTimers());

describe("NotificationToasts", () => {
  it("draws nothing while there is no popup", () => {
    const { baseElement } = render(
      <NotificationToasts toasts={[]} onDismiss={jest.fn()} />,
    );

    expect(
      screen.queryByRole("region", { name: "New notifications" }),
    ).not.toBeInTheDocument();
    expect(baseElement.querySelector("ul")).toBeNull();
  });

  it("shows the title, the message and the link of the notification", () => {
    render(<NotificationToasts toasts={[make()]} onDismiss={jest.fn()} />);

    const region = screen.getByRole("region", { name: "New notifications" });
    expect(
      within(region).getByText("You're registered for Cloud Native Day."),
    ).toBeInTheDocument();
    expect(
      within(region).getByText("Your ticket is ready in My tickets."),
    ).toBeInTheDocument();
    expect(
      within(region).getByRole("link", { name: "View ticket" }),
    ).toHaveAttribute(
      "href",
      "/my-tickets/8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10",
    );
  });

  it("is a polite live region, so a screen reader announces it without taking the focus", () => {
    render(<NotificationToasts toasts={[make()]} onDismiss={jest.fn()} />);

    expect(
      screen.getByRole("region", { name: "New notifications" }),
    ).toHaveAttribute("aria-live", "polite");
  });

  it("is drawn into <body>, outside the top bar that created it", () => {
    const { container } = render(
      <NotificationToasts toasts={[make()]} onDismiss={jest.fn()} />,
    );

    expect(container).toBeEmptyDOMElement();
    expect(
      screen.getByRole("region", { name: "New notifications" }).parentElement,
    ).toBe(document.body);
  });

  it("shows no link when the notification has nothing to open, and no empty message", () => {
    render(
      <NotificationToasts
        toasts={[
          make({
            type: "password_changed",
            title: "Your password was changed.",
            body: "",
            action: undefined,
          }),
        ]}
        onDismiss={jest.fn()}
      />,
    );

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText("Your password was changed.")).toBeInTheDocument();
  });

  it("shows several popups, the newest first", () => {
    render(
      <NotificationToasts
        toasts={[
          make({ id: "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d02", title: "Second" }),
          make({ id: "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01", title: "First" }),
        ]}
        onDismiss={jest.fn()}
      />,
    );

    const titles = screen
      .getAllByRole("listitem")
      .map((item) => within(item).getByText(/First|Second/).textContent);
    // The newest is the closest to the corner (the list is reversed on screen).
    expect(titles).toEqual(["Second", "First"]);
  });

  it("dismisses a popup by its id with the close button, which says which one it closes", async () => {
    const onDismiss = jest.fn();
    render(<NotificationToasts toasts={[make()]} onDismiss={onDismiss} />);

    await userEvent.click(
      screen.getByRole("button", {
        name: "Dismiss: You're registered for Cloud Native Day.",
      }),
    );

    expect(onDismiss).toHaveBeenCalledWith(make().id);
  });

  it("dismisses the popup when its link is followed", async () => {
    const onDismiss = jest.fn();
    render(<NotificationToasts toasts={[make()]} onDismiss={onDismiss} />);

    await userEvent.click(screen.getByRole("link", { name: "View ticket" }));

    expect(onDismiss).toHaveBeenCalledWith(make().id);
  });

  describe("closing by itself", () => {
    it("closes after 8 seconds", () => {
      jest.useFakeTimers();
      const onDismiss = jest.fn();
      render(<NotificationToasts toasts={[make()]} onDismiss={onDismiss} />);

      act(() => jest.advanceTimersByTime(7_999));
      expect(onDismiss).not.toHaveBeenCalled();
      act(() => jest.advanceTimersByTime(1));

      expect(onDismiss).toHaveBeenCalledTimes(1);
      expect(onDismiss).toHaveBeenCalledWith(make().id);
    });

    it("waits while the mouse is over it, and counts the 8 seconds again once it leaves", () => {
      jest.useFakeTimers();
      const onDismiss = jest.fn();
      render(<NotificationToasts toasts={[make()]} onDismiss={onDismiss} />);
      const toast = screen.getByRole("listitem");

      act(() => {
        toast.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
      });
      // React listens to mouseover for onMouseEnter.
      act(() => jest.advanceTimersByTime(60_000));
      expect(onDismiss).not.toHaveBeenCalled();

      act(() => {
        toast.dispatchEvent(new MouseEvent("mouseout", { bubbles: true }));
      });
      act(() => jest.advanceTimersByTime(8_000));
      expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    it("waits while the keyboard is inside it (a link about to be pressed is not taken away)", async () => {
      jest.useFakeTimers({ advanceTimers: true });
      const onDismiss = jest.fn();
      render(<NotificationToasts toasts={[make()]} onDismiss={onDismiss} />);

      act(() => screen.getByRole("link", { name: "View ticket" }).focus());
      act(() => jest.advanceTimersByTime(60_000));

      expect(onDismiss).not.toHaveBeenCalled();
    });

    it("has a timer of its own for each popup", () => {
      jest.useFakeTimers();
      const onDismiss = jest.fn();
      render(
        <NotificationToasts
          toasts={[
            make({ id: "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d02" }),
            make({ id: "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01" }),
          ]}
          onDismiss={onDismiss}
        />,
      );

      act(() => jest.advanceTimersByTime(8_000));

      expect(onDismiss).toHaveBeenCalledTimes(2);
    });

    it("stops the timer when the popup is gone, so nothing is dismissed twice", () => {
      jest.useFakeTimers();
      const onDismiss = jest.fn();
      const { rerender } = render(
        <NotificationToasts toasts={[make()]} onDismiss={onDismiss} />,
      );

      rerender(<NotificationToasts toasts={[]} onDismiss={onDismiss} />);
      act(() => jest.advanceTimersByTime(60_000));

      expect(onDismiss).not.toHaveBeenCalled();
    });
  });
});
