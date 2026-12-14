/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { SerwistProvider } from "@serwist/next/react";
import { ServiceWorkerProvider } from "../ServiceWorkerProvider";

// The real provider registers a worker in the browser. Here only the props it receives matter.
jest.mock("@serwist/next/react", () => ({
  SerwistProvider: jest.fn(({ children }) => children),
}));

function propsPassedToSerwist() {
  return jest.mocked(SerwistProvider).mock.calls[0][0];
}

beforeEach(() => jest.mocked(SerwistProvider).mockClear());

describe("ServiceWorkerProvider", () => {
  it("renders its children", () => {
    render(
      <ServiceWorkerProvider>
        <p>app content</p>
      </ServiceWorkerProvider>,
    );

    expect(screen.getByText("app content")).toBeInTheDocument();
  });

  it("registers the built worker at /sw.js", () => {
    render(<ServiceWorkerProvider>x</ServiceWorkerProvider>);

    expect(propsPassedToSerwist().swUrl).toBe("/sw.js");
  });

  it("is disabled outside production, so pnpm dev never caches files", () => {
    // NODE_ENV is "test" under Jest.
    render(<ServiceWorkerProvider>x</ServiceWorkerProvider>);

    expect(propsPassedToSerwist().disable).toBe(true);
  });

  it("is enabled in production", () => {
    jest.replaceProperty(process.env, "NODE_ENV", "production");
    try {
      render(<ServiceWorkerProvider>x</ServiceWorkerProvider>);

      expect(propsPassedToSerwist().disable).toBe(false);
    } finally {
      jest.restoreAllMocks();
    }
  });

  it("never reloads the page when the connection returns", () => {
    render(<ServiceWorkerProvider>x</ServiceWorkerProvider>);

    expect(propsPassedToSerwist().reloadOnOnline).toBe(false);
  });

  it("never lets the worker cache every page the user visits (signed-in pages included)", () => {
    render(<ServiceWorkerProvider>x</ServiceWorkerProvider>);

    expect(propsPassedToSerwist().cacheOnNavigation).toBe(false);
  });
});
