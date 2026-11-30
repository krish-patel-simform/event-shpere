const BRAND_NAMES: Record<string, string> = {
  visa: "Visa",
  mastercard: "Mastercard",
  amex: "American Express",
  discover: "Discover",
  diners: "Diners Club",
  jcb: "JCB",
  unionpay: "UnionPay",
  cartes_bancaires: "Cartes Bancaires",
};

/** "visa" → "Visa". An unknown brand is shown capitalised rather than hidden. */
export function cardBrandName(brand: string): string {
  const known = BRAND_NAMES[brand];
  if (known) return known;
  return brand
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/** "12 / 2030": the card's own expiry, month padded, as the design writes it. */
export function formatCardExpiry(expMonth: number, expYear: number): string {
  return `${String(expMonth).padStart(2, "0")} / ${expYear}`;
}

/** A card is good through the last day of its expiry month. */
export function isCardExpired(
  expMonth: number,
  expYear: number,
  at: Date = new Date(),
): boolean {
  const year = at.getFullYear();
  return expYear < year || (expYear === year && expMonth < at.getMonth() + 1);
}
