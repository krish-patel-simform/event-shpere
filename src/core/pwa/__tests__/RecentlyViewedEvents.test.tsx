/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { RecentlyViewedEvents } from "../RecentlyViewedEvents";
import {
  recordRecentEvent,
  recentEventPath,
  RECENT_EVENTS_KEY,
} from "../recently-viewed";

/** The saved pages the (fake) Cache API knows about. */
function saveInCache(...slugs: string[]) {
  const saved = slugs.map(recentEventPath);
  Object.defineProperty(globalThis, "caches", {
    configurable: true,
    value: {
      open: async () => ({
        match: async (path: string) =>
          saved.includes(path) ? ({} as Response) : undefined,
      }),
    },
  });
}

afterEach(() => {
  localStorage.clear();
  Reflect.deleteProperty(globalThis, "caches");
});

describe("RecentlyViewedEvents", () => {
  it("renders nothing when no event was viewed (no empty heading)", async () => {
    saveInCache();
    const { container } = render(<RecentlyViewedEvents />);

    await Promise.resolve();
    expect(container).toBeEmptyDOMElement();
  });

  it("lists viewed events that are saved, newest first, as links to their pages", async () => {
    saveInCache("a", "b");
    recordRecentEvent({ slug: "a", title: "Alpha Conf" });
    recordRecentEvent({ slug: "b", title: "Beta Summit" });

    render(<RecentlyViewedEvents />);

    const links = await screen.findAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([
      "Beta Summit",
      "Alpha Conf",
    ]);
    expect(links[0]).toHaveAttribute("href", "/events/b");
  });

  it("does not offer an event whose page is not saved: the link would show the offline page again", async () => {
    saveInCache("a");
    recordRecentEvent({ slug: "a", title: "Alpha Conf" });
    recordRecentEvent({ slug: "b", title: "Beta Summit" });

    render(<RecentlyViewedEvents />);

    expect(await screen.findByText("Alpha Conf")).toBeInTheDocument();
    expect(screen.queryByText("Beta Summit")).not.toBeInTheDocument();
  });

  it("renders nothing when none of the viewed events is saved", async () => {
    saveInCache();
    recordRecentEvent({ slug: "a", title: "Alpha Conf" });
    const { container } = render(<RecentlyViewedEvents />);

    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(container).toBeEmptyDOMElement();
  });

  it("ignores a damaged stored value", async () => {
    saveInCache("a");
    localStorage.setItem(RECENT_EVENTS_KEY, "{broken");
    const { container } = render(<RecentlyViewedEvents />);

    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(container).toBeEmptyDOMElement();
  });

  it("has an accessible name for the list", async () => {
    saveInCache("a");
    recordRecentEvent({ slug: "a", title: "Alpha Conf" });

    render(<RecentlyViewedEvents />);

    expect(
      await screen.findByRole("navigation", {
        name: "Recently viewed, available offline",
      }),
    ).toBeInTheDocument();
  });
});
