/** How many pages `total` rows make at `pageSize` per page: at least one, even with no rows. */
export function pageCountOf(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}

/**
 * The page buttons: every page when there are few, otherwise the first, the last and the pages
 * around the current one, with "gap" where pages are skipped. `[1, "gap", 4, 5, 6, "gap", 12]`.
 */
export function pageNumbers(
  page: number,
  pageCount: number,
): (number | "gap")[] {
  if (pageCount <= 7) {
    return Array.from({ length: pageCount }, (_, index) => index + 1);
  }
  const wanted = new Set([1, pageCount, page - 1, page, page + 1]);
  const pages = [...wanted]
    .filter((n) => n >= 1 && n <= pageCount)
    .sort((a, b) => a - b);
  const result: (number | "gap")[] = [];
  pages.forEach((n, index) => {
    const before = pages[index - 1];
    if (before !== undefined && n - before > 1) result.push("gap");
    result.push(n);
  });
  return result;
}
