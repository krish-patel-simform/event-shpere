/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { usePathname } from "next/navigation";
import { OfflinePageSaver } from "../OfflinePageSaver";
import { savePageForOffline } from "../save-page-for-offline";

jest.mock("next/navigation", () => ({ usePathname: jest.fn() }));

const postMessage = jest.fn();

type FakeController = { postMessage: jest.Mock };

/**
 * jsdom has no service worker. This one can emit events (like "controllerchange"), and `controller`
 * is what controls the page right now (null = nothing yet, as on the very first visit).
 */
function fakeServiceWorker(controller: FakeController | null) {
  const worker = Object.assign(new EventTarget(), { controller });
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: worker,
  });
  return worker;
}

function setOnline(online: boolean) {
  Object.defineProperty(navigator, "onLine", {
    configurable: true,
    value: online,
  });
}

const savedMessage = (path: string) => ({
  type: "CACHE_URLS",
  payload: { urlsToCache: [path] },
});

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

    expect(postMessage).toHaveBeenCalledWith(
      savedMessage("/events/summer-fest"),
    );
  });

  it.each([
    "/dashboard",
    "/my-agenda/build",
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
  function renderSaver() {
    const client = new QueryClient();
    const refetch = jest.spyOn(client, "refetchQueries").mockResolvedValue();
    // A NEW element each time: re-rendering the same element object is skipped by React.
    const ui = () => (
      <QueryClientProvider client={client}>
        <OfflinePageSaver />
      </QueryClientProvider>
    );
    const view = render(ui());
    return { refetch, rerenderSaver: () => view.rerender(ui()), ...view };
  }

  it("offers the page it is on to the worker, and renders nothing", () => {
    jest.mocked(usePathname).mockReturnValue("/events/summer-fest");

    const { container } = renderSaver();

    expect(container).toBeEmptyDOMElement();
    expect(postMessage).toHaveBeenCalledTimes(1);
  });

  it("offers the new page again when the user moves to another one", () => {
    jest.mocked(usePathname).mockReturnValue("/events");
    const { rerenderSaver } = renderSaver();

    jest.mocked(usePathname).mockReturnValue("/events/summer-fest");
    rerenderSaver();

    expect(postMessage).toHaveBeenCalledTimes(2);
    expect(postMessage).toHaveBeenLastCalledWith(
      savedMessage("/events/summer-fest"),
    );
  });

  describe("the very first visit: the worker takes control after the page has loaded", () => {
    it("asks again, and re-requests the data on screen, when control arrives", () => {
      jest.mocked(usePathname).mockReturnValue("/events/summer-fest");
      const worker = fakeServiceWorker(null);
      const { refetch } = renderSaver();
      // At load nothing controls the page: nobody could hear the first request.
      expect(postMessage).not.toHaveBeenCalled();

      Object.assign(worker, { controller: { postMessage } });
      worker.dispatchEvent(new Event("controllerchange"));

      expect(postMessage).toHaveBeenCalledWith(
        savedMessage("/events/summer-fest"),
      );
      // The page's own requests went out before the worker was in charge: ask for them again.
      expect(refetch).toHaveBeenCalledWith({ type: "active" });
    });

    it("does nothing when control arrives on a page that must not be saved", () => {
      jest.mocked(usePathname).mockReturnValue("/payment-history");
      const worker = fakeServiceWorker(null);
      const { refetch } = renderSaver();

      Object.assign(worker, { controller: { postMessage } });
      worker.dispatchEvent(new Event("controllerchange"));

      expect(postMessage).not.toHaveBeenCalled();
      expect(refetch).not.toHaveBeenCalled();
    });

    it("stops listening when the page goes away", () => {
      jest.mocked(usePathname).mockReturnValue("/events/summer-fest");
      const worker = fakeServiceWorker(null);
      const { refetch, unmount } = renderSaver();

      unmount();
      Object.assign(worker, { controller: { postMessage } });
      worker.dispatchEvent(new Event("controllerchange"));

      expect(postMessage).not.toHaveBeenCalled();
      expect(refetch).not.toHaveBeenCalled();
    });
  });
});
