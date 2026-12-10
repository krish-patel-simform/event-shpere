/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render } from "@testing-library/react";
import { usePathname } from "next/navigation";
import { OfflinePageSaver } from "../OfflinePageSaver";
import { savePageForOffline } from "../save-page-for-offline";

jest.mock("next/navigation", () => ({ usePathname: jest.fn() }));

const postMessage = jest.fn();

/** jsdom has no service worker. `controller` is what the page is controlled by (null = nothing). */
function fakeServiceWorker(controller: { postMessage: jest.Mock } | null) {
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { controller },
  });
}

function setOnline(online: boolean) {
  Object.defineProperty(navigator, "onLine", {
    configurable: true,
    value: online,
  });
}

beforeEach(() => {
  postMessage.mockClear();
  fakeServiceWorker({ postMessage });
  setOnline(true);
});

afterEach(() => {
  Reflect.deleteProperty(navigator, "serviceWorker");
  Reflect.deleteProperty(navigator, "onLine");
});

describe("savePageForOffline", () => {
  it("asks the worker to save a public page", () => {
    savePageForOffline("/events/summer-fest");

    expect(postMessage).toHaveBeenCalledWith({
      type: "CACHE_URLS",
      payload: { urlsToCache: ["/events/summer-fest"] },
    });
  });

  it.each([
    "/dashboard",
    "/my-tickets",
    "/payment-history",
    "/organizer/events",
    "/events/summer-fest/checkout/p1",
  ])("never sends %s (not a public page)", (path) => {
    savePageForOffline(path);

    expect(postMessage).not.toHaveBeenCalled();
  });

  it("does nothing while offline: there is nothing to fetch", () => {
    setOnline(false);

    savePageForOffline("/events/summer-fest");

    expect(postMessage).not.toHaveBeenCalled();
  });

  it("does nothing when no worker controls the page yet (first visit, or pnpm dev)", () => {
    fakeServiceWorker(null);

    expect(() => savePageForOffline("/events/summer-fest")).not.toThrow();
    expect(postMessage).not.toHaveBeenCalled();
  });

  it("does nothing in a browser without service workers", () => {
    Reflect.deleteProperty(navigator, "serviceWorker");

    expect(() => savePageForOffline("/events/summer-fest")).not.toThrow();
  });
});

describe("OfflinePageSaver", () => {
  it("offers the page it is on to the worker, and renders nothing", () => {
    jest.mocked(usePathname).mockReturnValue("/events/summer-fest");

    const { container } = render(<OfflinePageSaver />);

    expect(container).toBeEmptyDOMElement();
    expect(postMessage).toHaveBeenCalledTimes(1);
  });

  it("offers the new page again when the user moves to another one", () => {
    jest.mocked(usePathname).mockReturnValue("/events");
    const { rerender } = render(<OfflinePageSaver />);

    jest.mocked(usePathname).mockReturnValue("/events/summer-fest");
    rerender(<OfflinePageSaver />);

    expect(postMessage).toHaveBeenCalledTimes(2);
    expect(postMessage).toHaveBeenLastCalledWith({
      type: "CACHE_URLS",
      payload: { urlsToCache: ["/events/summer-fest"] },
    });
  });
});
