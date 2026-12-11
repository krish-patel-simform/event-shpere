/**
 * Class names that make ONE `<table>` markup work on every screen: a real table from `md` up, and
 * on phones every row becomes a card whose cells stack, each under its own small label. One markup
 * (not a table plus a second card list) keeps screen readers, tests and the DOM honest.
 *
 *   <table className={RESPONSIVE_TABLE}>
 *     <thead className={RESPONSIVE_THEAD}>…</thead>      // visually hidden on phones
 *     <tbody className={RESPONSIVE_TBODY}>
 *       <tr className={RESPONSIVE_ROW}>
 *         <td className={RESPONSIVE_CELL} data-label="City">…</td>  // label shown on phones only
 *
 * A cell without `data-label` shows no label (the name cell, the actions cell). An empty cell is
 * hidden on phones, so it does not leave a gap in the card.
 */
export const RESPONSIVE_TABLE = "block w-full text-sm md:table";

export const RESPONSIVE_THEAD =
  "bg-surface-subtle text-left text-xs uppercase tracking-wide text-muted max-md:sr-only";

export const RESPONSIVE_TBODY = "block md:table-row-group";

export const RESPONSIVE_ROW =
  "relative block border-t border-line max-md:space-y-2 max-md:p-4 md:table-row";

/** The row-menu cell: pinned to the card's top-right corner on phones, a normal cell from `md`. */
export const RESPONSIVE_ACTIONS_CELL =
  "max-md:absolute max-md:right-2 max-md:top-3 md:text-right";

export const RESPONSIVE_CELL =
  "block max-md:empty:hidden md:table-cell md:px-4 md:py-3 " +
  "data-[label]:before:mb-0.5 data-[label]:before:block data-[label]:before:text-xs " +
  "data-[label]:before:font-semibold data-[label]:before:uppercase " +
  "data-[label]:before:tracking-wide data-[label]:before:text-muted " +
  "data-[label]:before:content-[attr(data-label)] md:data-[label]:before:hidden";
