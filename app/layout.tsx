import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import { Suspense } from "react";
import { env } from "@/src/config/env";
import { QueryProvider } from "@/src/core/api-client/QueryProvider";
import { OfflinePageSaver } from "@/src/core/pwa/OfflinePageSaver";
import { PWA_BAR_COLORS } from "@/src/core/pwa/pwa-colors";
import { ServiceWorkerProvider } from "@/src/core/pwa/ServiceWorkerProvider";
import { UpdatePrompt } from "@/src/core/pwa/UpdatePrompt";
import { THEME_INIT_SCRIPT } from "@/src/core/theme/theme";
import { StoreProvider } from "@/src/redux/StoreProvider";
import "./globals.css";
import { SpeedInsights } from "@vercel/speed-insights/next";

// IBM Plex is not a variable font, so the weights we use are listed explicitly.
const plexSans = IBM_Plex_Sans({
  variable: "--font-plex-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
});

export const metadata: Metadata = {
  // The public address of the app. Link previews (og:image, og:url, the canonical link) need
  // ABSOLUTE URLs: with this, a page can give "/events/my-event" and Next adds the origin.
  // Set APP_URL in production (it is the same value the emails use for their links).
  metadataBase: new URL(env.APP_URL),
  title: { default: "EventSphere", template: "%s · EventSphere" },
  description:
    "Plan, run and attend events in one place: registrations, schedules, live polls and updates.",
  // iOS Safari. It reads the manifest too (iOS 16.4+), but these tags are what older versions
  // use. The home screen icon is app/apple-icon.png, which Next links automatically.
  appleWebApp: {
    // Open without Safari's address bar and tabs once added to the home screen.
    capable: true,
    // The name under the home screen icon (otherwise iOS uses the page <title>).
    title: "EventSphere",
    // The clock bar: "default" is dark text on a light bar, so it stays readable on our white top bar.
    statusBarStyle: "default",
  },
};

// The bar around the app (address bar in a browser, status bar when installed), per color scheme.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: PWA_BAR_COLORS.light },
    { media: "(prefers-color-scheme: dark)", color: PWA_BAR_COLORS.dark },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: the inline script below sets data-theme on <html> before React
    // hydrates, which is expected (see "Preventing flash before hydration" in the Next.js docs).
    <html
      lang="en"
      suppressHydrationWarning
      className={`${plexSans.variable} ${plexMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <ServiceWorkerProvider>
          <StoreProvider>
            <QueryProvider>
              {children}
              {/* Inside QueryProvider: it re-requests the page's data when the worker takes control.
                  Suspense: with Cache Components, reading the current path must not block the page. */}
              <Suspense fallback={null}>
                <OfflinePageSaver />
              </Suspense>
            </QueryProvider>
            {/* Needs the service worker provider (it reads the registered worker), nothing else. */}
            <UpdatePrompt />
          </StoreProvider>
        </ServiceWorkerProvider>
        <SpeedInsights />
      </body>
    </html>
  );
}
