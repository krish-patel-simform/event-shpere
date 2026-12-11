// The colors the browser needs to know BEFORE our CSS loads: the splash screen and the browser
// or OS bar around the app. A manifest is plain data, so it cannot read the CSS variables in
// app/globals.css. These are copies of those values: change both together.

/** `--brand` (light theme). The title bar color of the installed app on desktop. */
export const PWA_THEME_COLOR = "#1d4e8f";

/**
 * Splash screen background while the installed app starts. White, because the icon is a blue
 * calendar with a transparent background: it needs a light color behind it to be seen.
 */
export const PWA_BACKGROUND_COLOR = "#ffffff";

/**
 * The bar color per color scheme, for `viewport.themeColor` in app/layout.tsx. Same as `--surface`
 * (the top bar), so the browser bar and the app's own top bar look like one piece.
 */
export const PWA_BAR_COLORS = {
  light: "#ffffff",
  dark: "#131b27",
} as const;
