/** What paying with the chosen method came to, as far as the browser can tell. */
export type PayOutcome =
  /** Stripe took the payment. Only the webhook confirms it, so the page waits. */
  | { kind: "confirming" }
  /** The card was refused: a sentence for the buyer. The same payment can be tried again. */
  | { kind: "declined"; message: string };
