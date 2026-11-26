import { CreditCard } from "lucide-react";

const MARK_BOX =
  "inline-flex h-7 w-11 flex-none items-center justify-center rounded border border-line bg-white";

/**
 * The little brand badge in front of a saved card. Brand colours are fixed on purpose (a Visa mark
 * is always Visa blue, in dark mode too, on its own white tile). An unknown brand gets a plain
 * card icon rather than a wrong logo. Decorative: the row's text names the brand.
 */
export function CardBrandMark({ brand }: { brand: string }) {
  if (brand === "visa") {
    return (
      <span
        aria-hidden="true"
        className={`${MARK_BOX} text-[13px] font-extrabold italic text-[#1A1F71]`}
      >
        VISA
      </span>
    );
  }
  if (brand === "mastercard") {
    return (
      <span aria-hidden="true" className={MARK_BOX}>
        <span className="-mr-1.5 size-3.5 rounded-full bg-[#EB001B]" />
        <span className="size-3.5 rounded-full bg-[#F79E1B] opacity-90" />
      </span>
    );
  }
  if (brand === "rupay") {
    return (
      <span
        aria-hidden="true"
        className={`${MARK_BOX} text-[11px] font-bold text-[#1B6E3C]`}
      >
        RuPay
      </span>
    );
  }
  if (brand === "amex") {
    return (
      <span
        aria-hidden="true"
        className={`${MARK_BOX} text-[10px] font-extrabold text-[#2E77BB]`}
      >
        AMEX
      </span>
    );
  }
  return (
    <span aria-hidden="true" className={`${MARK_BOX} text-[#5B6573]`}>
      <CreditCard className="size-4" />
    </span>
  );
}
