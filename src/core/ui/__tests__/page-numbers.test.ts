import { pageCountOf, pageNumbers } from "../page-numbers";

describe("pageCountOf", () => {
  it("counts pages, at least one", () => {
    expect(pageCountOf(14, 10)).toBe(2);
    expect(pageCountOf(10, 10)).toBe(1);
    expect(pageCountOf(0, 10)).toBe(1);
  });
});

describe("pageNumbers", () => {
  it("lists every page when there are few", () => {
    expect(pageNumbers(1, 1)).toEqual([1]);
    expect(pageNumbers(3, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(pageNumbers(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("skips pages with a gap when there are many", () => {
    expect(pageNumbers(1, 12)).toEqual([1, 2, "gap", 12]);
    expect(pageNumbers(6, 12)).toEqual([1, "gap", 5, 6, 7, "gap", 12]);
    expect(pageNumbers(12, 12)).toEqual([1, "gap", 11, 12]);
  });

  it("does not add a gap between neighbours", () => {
    expect(pageNumbers(3, 12)).toEqual([1, 2, 3, 4, "gap", 12]);
  });
});
