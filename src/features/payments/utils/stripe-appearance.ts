import type {
  Appearance,
  StripePaymentElementOptions,
} from "@stripe/stripe-js";

/**
 * What the Payment Element shows. Cards only and nothing extra: no Link (the email, mobile and
 * name box that signs the person up to Stripe's wallet), no Apple Pay or Google Pay, and no Stripe
 * consent line, because the panel shows EventSphere's own consent text under the form. The card
 * number is still typed into Stripe's iframe: none of this changes where card data goes.
 */
export const PAYMENT_ELEMENT_OPTIONS: StripePaymentElementOptions = {
  layout: "tabs",
  wallets: { link: "never", applePay: "never", googlePay: "never" },
  terms: { card: "never" },
};

/**
 * Turns one design token (`--surface`) into the real colour it has right now. Our tokens are
 * `light-dark(a, b)`, which Stripe cannot read, and the iframe cannot see our CSS variables, so the
 * browser resolves it on a throw-away element: "rgb(19, 27, 39)". Empty when the browser cannot
 * (tests), so the caller falls back to Stripe's default.
 */
function resolveToken(token: string): string | undefined {
  const probe = document.createElement("span");
  probe.style.display = "none";
  probe.style.color = `var(${token})`;
  document.body.appendChild(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color || undefined;
}

/**
 * Makes Stripe's form look like our inputs (same border, radius, focus ring, label weight and
 * colours) in the theme that is on screen now. Read once, when the form opens; a theme switch while
 * the form is open shows on the next open. The font is the system font: Stripe's iframe cannot use
 * our self-hosted one.
 */
export function buildStripeAppearance(): Appearance {
  const surface = resolveToken("--surface");
  const text = resolveToken("--foreground");
  const muted = resolveToken("--muted");
  const line = resolveToken("--field");
  const brand = resolveToken("--brand");
  const danger = resolveToken("--danger");

  return {
    theme: "flat",
    variables: {
      fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif",
      fontSizeBase: "14px",
      spacingUnit: "4px",
      borderRadius: "4px",
      ...(brand && { colorPrimary: brand }),
      ...(surface && { colorBackground: surface }),
      ...(text && { colorText: text }),
      ...(muted && { colorTextSecondary: muted, colorTextPlaceholder: muted }),
      ...(danger && { colorDanger: danger }),
    },
    rules: {
      ".Input": {
        ...(line && { border: `1px solid ${line}` }),
        ...(surface && { backgroundColor: surface }),
        boxShadow: "none",
        padding: "10px 12px",
      },
      ".Input:focus": {
        ...(brand && {
          border: `1px solid ${brand}`,
          boxShadow: `0 0 0 1px ${brand}`,
        }),
        outline: "none",
      },
      ".Input--invalid": {
        ...(danger && {
          border: `1px solid ${danger}`,
          boxShadow: "none",
        }),
      },
      ".Label": {
        fontWeight: "600",
        fontSize: "13px",
        ...(text && { color: text }),
      },
      ".Error": { fontSize: "13px" },
    },
  };
}
