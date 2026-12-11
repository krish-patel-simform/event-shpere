/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { AxiosRequestConfig } from "axios";
import {
  apiRequestPage,
  baseApiService,
} from "@/src/core/api-client/base-api.service";
import { EventBrowse } from "@/src/features/events";
import { SpeakerDirectory } from "@/src/features/speakers";
import { VenueDirectory } from "@/src/features/venues";
import { WARM_UP_DATA, WARM_UP_PAGES, isOfflinePagePath } from "../sw-routes";

// The REAL pages and the REAL api services; only the network call is replaced, to read the address
// each page asks for on its first view. The saved copy is found by the full address (query string
// included), so the worker's warm-up must use exactly these.
jest.mock("@/src/core/api-client/base-api.service", () => ({
  ...jest.requireActual("@/src/core/api-client/base-api.service"),
  apiRequest: jest.fn(() => new Promise(() => {})),
  apiRequestPage: jest.fn(() => new Promise(() => {})),
}));
jest.mock("@/src/features/auth", () => ({
  ...jest.requireActual("@/src/features/auth"),
  useHasPermission: jest.fn(() => false),
}));

const page = jest.mocked(apiRequestPage);

/** The address of the first request a page makes to this endpoint, as the browser would send it. */
function firstRequestTo(endpoint: string): string {
  const call = page.mock.calls.find(([config]) => config.url === endpoint);
  if (!call) throw new Error(`No request to ${endpoint}`);
  return baseApiService.getUri(call[0] as AxiosRequestConfig);
}

function open(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

beforeEach(() => page.mockClear());

describe("warm-up addresses match what the pages ask for", () => {
  it("events", () => {
    open(<EventBrowse />);

    expect(WARM_UP_DATA).toContain(firstRequestTo("/events"));
  });

  it("venues", () => {
    open(<VenueDirectory />);

    expect(WARM_UP_DATA).toContain(firstRequestTo("/venues"));
  });

  it("speakers", () => {
    open(<SpeakerDirectory />);

    expect(WARM_UP_DATA).toContain(firstRequestTo("/speakers"));
  });
});

describe("what the warm-up saves is allowed to be saved", () => {
  it("every page is on the public page allow-list", () => {
    for (const path of WARM_UP_PAGES) {
      expect(isOfflinePagePath(path)).toBe(true);
    }
  });

  it("is the three top-level pages and one data address for each", () => {
    expect(WARM_UP_PAGES).toEqual(["/events", "/venues", "/speakers"]);
    expect(WARM_UP_DATA).toHaveLength(3);
  });
});
