/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import OfflinePage from "@/app/offline/page";
import { recordRecentEvent } from "../recently-viewed";

describe("/offline page (shown by the service worker when a navigation fails)", () => {
  it("says the user is offline and explains why the page cannot open", () => {
    render(<OfflinePage />);

    expect(screen.getByText("You're offline")).toBeInTheDocument();
    expect(screen.getByText(/isn't saved on your device/)).toBeInTheDocument();
  });

  it("offers a way to the event list: without it an offline user could not get anywhere", () => {
    render(<OfflinePage />);

    expect(screen.getByRole("link", { name: "Browse events" })).toHaveAttribute(
      "href",
      "/events",
    );
  });

  it("offers only that one link, and no button, when no viewed event is saved", async () => {
    render(<OfflinePage />);
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  describe("recently viewed events", () => {
    afterEach(() => {
      localStorage.clear();
      Reflect.deleteProperty(globalThis, "caches");
    });

    it("lists the events the user opened that are saved, after the browse link", async () => {
      Object.defineProperty(globalThis, "caches", {
        configurable: true,
        value: {
          open: async () => ({
            match: async () => ({}) as Response,
          }),
        },
      });
      recordRecentEvent({ slug: "devconf", title: "DevConf 2027" });

      render(<OfflinePage />);

      expect(
        await screen.findByRole("link", { name: "DevConf 2027" }),
      ).toHaveAttribute("href", "/events/devconf");
      expect(
        screen.getByRole("link", { name: "Browse events" }),
      ).toBeInTheDocument();
    });
  });
});
