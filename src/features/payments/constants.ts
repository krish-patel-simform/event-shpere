// Fixed values of the payments feature. Plain data (no React, no server code), shared by the server
// and the screens, so each number is written once and the two cannot disagree.

/**
 * How long a seat stays held while the buyer pays: a fixed 15 minutes, no extension. The server
 * uses it to set the end of the hold; the screens use it in their words ("held for 15 minutes").
 */
export const SEAT_HOLD_MINUTES = 15;
