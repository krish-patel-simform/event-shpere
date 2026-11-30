/** @jest-environment jsdom */
import { renderHook } from "@testing-library/react";
import {
  readPaymentReturn,
  useReadPaymentReturn,
} from "../useReadPaymentReturn";

let mockSearch = "";
const mockReplace = jest.fn();
jest.mock("next/navigation", () => ({
  usePathname: () => "/events/devfest/checkout/abc",
  useRouter: () => ({ replace: mockReplace }),
  useSearchParams: () => new URLSearchParams(mockSearch),
}));

const query = (
  status: string | null,
  intentId: string | null = "pi_3Abc123Def456",
) => {
  const params = new URLSearchParams();
  if (intentId) params.set("payment_intent", intentId);
  params.set("payment_intent_client_secret", "pi_3Abc123Def456_secret_xyz");
  if (status) params.set("redirect_status", status);
  return params;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockSearch = "";
});

describe("readPaymentReturn", () => {
  it.each([
    ["succeeded", "accepted"],
    ["processing", "accepted"],
    ["failed", "refused"],
    ["requires_action", "none"],
    [null, "none"],
  ])("reads redirect_status %s as %s", (status, expected) => {
    expect(readPaymentReturn(query(status))).toBe(expected);
  });

  it("ignores an id that does not look like a payment intent", () => {
    expect(readPaymentReturn(query("succeeded", "seti_3Abc123Def456"))).toBe(
      "none",
    );
    expect(readPaymentReturn(query("succeeded", "pi_;drop"))).toBe("none");
    expect(readPaymentReturn(query("succeeded", null))).toBe("none");
  });

  it("is none for an address with no Stripe parameters", () => {
    expect(readPaymentReturn(new URLSearchParams())).toBe("none");
  });
});

describe("useReadPaymentReturn", () => {
  it("answers none and leaves the address alone for a normal visit", () => {
    const { result } = renderHook(() => useReadPaymentReturn());

    expect(result.current).toBe("none");
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("answers accepted and removes every Stripe parameter, the client secret too", () => {
    mockSearch = query("succeeded").toString();

    const { result } = renderHook(() => useReadPaymentReturn());

    expect(result.current).toBe("accepted");
    expect(mockReplace).toHaveBeenCalledWith("/events/devfest/checkout/abc");
  });

  it("answers refused when the bank said no", () => {
    mockSearch = query("failed").toString();

    const { result } = renderHook(() => useReadPaymentReturn());

    expect(result.current).toBe("refused");
  });

  it("keeps its answer after the address has been cleaned", () => {
    mockSearch = query("succeeded").toString();
    const { result, rerender } = renderHook(() => useReadPaymentReturn());

    mockSearch = "";
    rerender();

    expect(result.current).toBe("accepted");
  });

  it("cleans the address even when the answer is not believed", () => {
    mockSearch = query("succeeded", "not-an-intent").toString();

    const { result } = renderHook(() => useReadPaymentReturn());

    expect(result.current).toBe("none");
    expect(mockReplace).toHaveBeenCalledTimes(1);
  });
});
