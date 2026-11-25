// Money on this screen. The API speaks paise (whole numbers); the admin types and reads rupees.
// Conversions use text and whole numbers only, never floating point, so ₹49.99 is exactly 4999.

const RUPEE_FORMAT = new Intl.NumberFormat("en-IN");

/**
 * Rupees typed as text ("60", "60.5", "60.50") to paise (6000, 6050). null when the text is not
 * a plain amount with at most 2 decimals.
 */
export function rupeesToPaise(text: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!match) return null;
  const rupees = Number(match[1]);
  const paise = match[2] ? Number(match[2].padEnd(2, "0")) : 0;
  return rupees * 100 + paise;
}

/**
 * Paise as rupees: "₹60", "₹60.50", "₹1,500". `fixed` always shows two decimals ("₹60.00"), for
 * the history table where the rows line up.
 */
export function formatRupees(
  paise: number,
  { fixed = false }: { fixed?: boolean } = {},
): string {
  const rupees = Math.floor(paise / 100);
  const rest = paise % 100;
  const whole = RUPEE_FORMAT.format(rupees);
  if (rest === 0 && !fixed) return `₹${whole}`;
  return `₹${whole}.${String(rest).padStart(2, "0")}`;
}
