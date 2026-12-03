/** @jest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { usePageByCursor } from "../use-page-by-cursor";

const meta = { nextCursor: "txn_last", previousCursor: "txn_first" };

describe("usePageByCursor", () => {
  it("starts on the newest page, ten rows, with no cursor", () => {
    const { result } = renderHook(() => usePageByCursor());

    expect(result.current.pageSize).toBe(10);
    expect(result.current.after).toBeUndefined();
    expect(result.current.before).toBeUndefined();
  });

  it("starts with the page size it is given", () => {
    const { result } = renderHook(() => usePageByCursor(25));
    expect(result.current.pageSize).toBe(25);
  });

  it("goNext asks for the rows OLDER than the last row of the page (after)", () => {
    const { result } = renderHook(() => usePageByCursor());

    act(() => result.current.goNext(meta));

    expect(result.current.after).toBe("txn_last");
    expect(result.current.before).toBeUndefined();
  });

  it("goPrevious asks for the rows NEWER than the first row of the page (before)", () => {
    const { result } = renderHook(() => usePageByCursor());

    act(() => result.current.goPrevious(meta));

    expect(result.current.before).toBe("txn_first");
    expect(result.current.after).toBeUndefined();
  });

  it("going the other way drops the old cursor: they are never both set", () => {
    const { result } = renderHook(() => usePageByCursor());

    act(() => result.current.goNext(meta));
    act(() => result.current.goPrevious(meta));

    expect(result.current.before).toBe("txn_first");
    expect(result.current.after).toBeUndefined();
  });

  it.each([
    ["nothing loaded yet", undefined],
    ["no next cursor", { nextCursor: null, previousCursor: "txn_first" }],
    ["an absent next cursor", { previousCursor: "txn_first" }],
  ])("goNext does nothing with %s", (_name, noNext) => {
    const { result } = renderHook(() => usePageByCursor());

    act(() => result.current.goNext(noNext));

    expect(result.current.after).toBeUndefined();
    expect(result.current.before).toBeUndefined();
  });

  it.each([
    ["nothing loaded yet", undefined],
    ["no previous cursor", { nextCursor: "txn_last", previousCursor: null }],
  ])("goPrevious does nothing with %s", (_name, noPrevious) => {
    const { result } = renderHook(() => usePageByCursor());

    act(() => result.current.goNext(meta));
    act(() => result.current.goPrevious(noPrevious));

    // Still on the page it was on.
    expect(result.current.after).toBe("txn_last");
    expect(result.current.before).toBeUndefined();
  });

  it("backToNewest forgets the cursor", () => {
    const { result } = renderHook(() => usePageByCursor());
    act(() => result.current.goNext(meta));

    act(() => result.current.backToNewest());

    expect(result.current.after).toBeUndefined();
    expect(result.current.before).toBeUndefined();
  });

  it("changePageSize sets the size and goes back to the newest page", () => {
    const { result } = renderHook(() => usePageByCursor());
    act(() => result.current.goPrevious(meta));

    act(() => result.current.changePageSize(50));

    expect(result.current.pageSize).toBe(50);
    expect(result.current.after).toBeUndefined();
    expect(result.current.before).toBeUndefined();
  });
});
