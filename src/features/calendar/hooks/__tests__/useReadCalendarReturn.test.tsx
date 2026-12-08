/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import {
  readCalendarReturn,
  useReadCalendarReturn,
} from "../useReadCalendarReturn";

let mockSearch = "";
const mockReplace = jest.fn();
jest.mock("next/navigation", () => ({
  usePathname: () => "/my-agenda",
  useRouter: () => ({ replace: mockReplace }),
  useSearchParams: () => new URLSearchParams(mockSearch),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockSearch = "";
});

function renderReturn() {
  const client = new QueryClient();
  const spy = jest.spyOn(client, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { ...renderHook(() => useReadCalendarReturn(), { wrapper }), spy };
}

describe("readCalendarReturn", () => {
  it.each(["connected", "denied", "failed", "no_calendar_access"])(
    "knows the result word %s",
    (word) => {
      expect(readCalendarReturn(new URLSearchParams({ calendar: word }))).toBe(
        word,
      );
    },
  );

  it("ignores anything else, so the address cannot put its own words on the screen", () => {
    expect(
      readCalendarReturn(new URLSearchParams({ calendar: "<b>hi</b>" })),
    ).toBeNull();
    expect(readCalendarReturn(new URLSearchParams())).toBeNull();
  });
});

describe("useReadCalendarReturn", () => {
  it("answers the result, removes it from the address and reads the status again", () => {
    mockSearch = "calendar=denied";
    const { result, spy } = renderReturn();

    expect(result.current).toBe("denied");
    expect(mockReplace).toHaveBeenCalledWith("/my-agenda");
    expect(spy).toHaveBeenCalledWith({ queryKey: ["calendar", "status"] });
  });

  it("does nothing when the person did not come from Google", () => {
    const { result, spy } = renderReturn();

    expect(result.current).toBeNull();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(spy).not.toHaveBeenCalled();
  });
});
