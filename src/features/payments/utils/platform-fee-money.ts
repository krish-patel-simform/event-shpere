// Money on this screen. The API speaks cents (whole numbers); the admin types and reads dollars.
// Conversions use text and whole numbers only, never floating point, so $49.99 is exactly 4999.

const DOLLAR_FORMAT = new Intl.NumberFormat("en-US");

/**
 * Dollars typed as text ("60", "60.5", "60.50") to cents (6000, 6050). null when the text is not
 * a plain amount with at most 2 decimals.
 */
export function dollarsToCents(text: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!match) return null;
  const dollars = Number(match[1]);
  const cents = match[2] ? Number(match[2].padEnd(2, "0")) : 0;
  return dollars * 100 + cents;
}

/**
 * Cents as dollars: "$60", "$60.50", "$1,500". `fixed` always shows two decimals ("$60.00"), for
 * the history table where the rows line up.
 */
export function formatMoney(
  cents: number,
  { fixed = false }: { fixed?: boolean } = {},
): string {
  const dollars = Math.floor(cents / 100);
  const rest = cents % 100;
  const whole = DOLLAR_FORMAT.format(dollars);
  if (rest === 0 && !fixed) return `$${whole}`;
  return `$${whole}.${String(rest).padStart(2, "0")}`;
}
