/** @jest-environment jsdom */
import { renderHook } from "@testing-library/react";
import { useLastDefined } from "../use-last-defined";

describe("useLastDefined", () => {
  it("is the value while there is one", () => {
    const { result } = renderHook(({ value }) => useLastDefined(value), {
      initialProps: { value: 1 as number | undefined },
    });

    expect(result.current).toBe(1);
  });

  it("is undefined when there has never been a value", () => {
    const { result } = renderHook(() => useLastDefined<number>(undefined));

    expect(result.current).toBeUndefined();
  });

  it("keeps the last value while the new one is not there yet, then takes the new one", () => {
    const { result, rerender } = renderHook(
      ({ value }) => useLastDefined(value),
      { initialProps: { value: 5 as number | undefined } },
    );

    rerender({ value: undefined });
    expect(result.current).toBe(5);

    rerender({ value: 7 });
    expect(result.current).toBe(7);
  });
});
