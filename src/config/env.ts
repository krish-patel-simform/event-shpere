import { z } from "zod";

const envSchema = z.object({
  POSTGRESS_DB_URL: z.string().startsWith("postgres"),
  // Signs access tokens (HS256). Generate with: openssl rand -base64 48
  AUTH_JWT_SECRET: z.string().min(32),
  // Base URL used to build links in emails (set-password, login). Set it in production.
  APP_URL: z.url().default("http://localhost:3000"),
  // Redis for the background job queue (BullMQ), OTP codes and counters. Required, no fallback:
  // the app and the worker must use the Redis you configured, never silently a local one.
  REDIS_URL: z.string().startsWith("redis"),
  // Email delivery (Resend). Only the email worker needs them, so the app boots without;
  // sendEmail checks them when it runs. EMAIL_FROM must be on a domain verified in Resend
  // (for testing, Resend allows "onboarding@resend.dev").
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  EMAIL_TO: z.string(),
  // Strapi CMS. Organizers get an admin-panel account there after an admin verifies them.
  // STRAPI_URL is also the base of the register link emailed to them (no trailing slash).
  STRAPI_URL: z.url().default("http://localhost:1337"),
  // Shared secret for the server-to-server provisioning route; must equal
  // EVENTSPHERE_PROVISION_SECRET in Strapi's .env. Only the background worker needs it, so
  // the app boots without; the Strapi client checks it when it runs.
  STRAPI_PROVISION_SECRET: z.string().min(32).optional(),
  // Strapi API token (Settings → API Tokens, Custom) for the content API, e.g. creating the
  // draft Speaker entry. Optional so the app boots without; the Strapi client checks it.
  STRAPI_API_TOKEN: z.string().min(1).optional(),
  // Cloudinary, for profile photos (the same account Strapi's media uploads use: Cloudinary
  // dashboard → Settings → API Keys). Optional so the app boots without them (CI, tests); the
  // Cloudinary client checks them when it runs and answers 503 AVATAR_UNAVAILABLE. The API secret
  // is server-only: it signs uploads and deletes, and never reaches the browser.
  CLOUDINARY_CLOUD_NAME: z.string().trim().min(1).optional(),
  CLOUDINARY_API_KEY: z.string().trim().min(1).optional(),
  CLOUDINARY_API_SECRET: z.string().trim().min(1).optional(),
  // How many hours before an event starts the door opens for check-in. Production is always 6
  // unless you set this. Anywhere else (next dev, tests) it defaults to a year, so an event weeks
  // away can be tested; set it to 6 locally to try the real rule.
  CHECK_IN_OPENS_HOURS_BEFORE: z.coerce
    .number()
    .positive()
    .default(process.env.NODE_ENV === "production" ? 6 : 24 * 365),
  // The same for one SESSION: how many hours before it starts the door of that session opens.
  // Production is 2 unless you set this (big sessions need time to let everyone in); anywhere else
  // it is a year, so a session weeks away can be tested.
  SESSION_CHECK_IN_OPENS_HOURS_BEFORE: z.coerce
    .number()
    .positive()
    .default(process.env.NODE_ENV === "production" ? 2 : 24 * 365),
  // Only the seed script needs these, so they stay optional: the app must still boot
  // (locally and on Vercel) without them. seedAdmin validates them when it runs.
  SEED_ADMIN_EMAIL: z.string().optional(),

  SEED_ADMIN_PASSWORD: z.string().optional(),
  // Stripe test keys (Dashboard → Developers → API keys). Required: the app will not boot
  // without them, so set them in .env, CI and Vercel. Client components must NOT import this
  // file; they read process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY directly.
  STRIPE_SECRET_KEY: z
    .string()
    .trim()
    .startsWith("sk_", "STRIPE_SECRET_KEY must start with sk_"),
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: z
    .string()
    .trim()
    .startsWith(
      "pk_",
      "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY must start with pk_",
    ),
  // Signing secret of the Stripe event destination that sends the v2 account (thin) events to
  // /api/webhooks/stripe-connect. Optional so the app boots without it; the webhook route answers
  // 503 until it is set. Each destination has its own secret: never reuse one for another route.
  STRIPE_CONNECT_WEBHOOK_SECRET: z
    .string()
    .trim()
    .startsWith(
      "whsec_",
      "STRIPE_CONNECT_WEBHOOK_SECRET must start with whsec_",
    )
    .optional(),
  // Signing secret of the Stripe event destination that sends the PAYMENT events to
  // /api/webhooks/stripe-payment: payment_intent.*, and later the refund events (charge.refunded, ...),
  // which are ordinary platform events and need no secret of their own. Locally it is the whsec_
  // that `stripe listen --forward-to localhost:3000/api/webhooks/stripe-payment` prints. Optional so the
  // app boots without it; the route answers 503 until it is set. It is NOT the Connect secret
  // above: each destination (or `stripe listen` process) has its own.
  // The shared secret of the scheduled jobs (Vercel Cron). Vercel sends it as
  // `Authorization: Bearer <CRON_SECRET>` on every cron call when a variable of this name exists
  // in the project; a cron route refuses any call without it. At least 16 random characters
  // (Generate with: openssl rand -base64 32). Optional so the app boots without it; the cron
  // routes answer 503 until it is set.
  CRON_SECRET: z
    .string()
    .trim()
    .min(16, "CRON_SECRET must be at least 16 characters")
    .optional(),
  STRIPE_PAYMENT_WEBHOOK_SECRET: z
    .string()
    .trim()
    .startsWith(
      "whsec_",
      "STRIPE_PAYMENT_WEBHOOK_SECRET must start with whsec_",
    )
    .optional(),
  // Google Calendar (OAuth). From Google Cloud Console → Google Auth Platform → Clients. Optional
  // so the app boots without them (CI, tests); the calendar service checks them when it runs.
  GOOGLE_CLIENT_ID: z.string().trim().min(1),
  GOOGLE_CLIENT_SECRET: z.string().trim().min(1),
  // Must equal one of the redirect URIs of the OAuth client, character for character: locally
  // http://localhost:3000/api/google/callback, on Vercel https://<app>.vercel.app/api/google/callback.
  GOOGLE_REDIRECT_URI: z.url(),
  // Encrypts the refresh token before it is saved: 32 random bytes (the encryption code checks the
  // length). Generate with: openssl rand -base64 32. Never change it once tokens are saved: they
  // could no longer be read. Use a different one in production.
  GOOGLE_TOKEN_ENCRYPTION_KEY: z.string().trim().min(32),
  // Web Push (VAPID). The key pair proves to the browsers' push services that a message comes from
  // this server. Generate it ONCE and never change it after people subscribed: a subscription is
  // tied to the public key and would stop working. All three are optional so the app boots without
  // them (CI, tests); the push code checks them when it runs and answers 503 PUSH_NOT_CONFIGURED.
  // The PUBLIC key has the NEXT_PUBLIC_ prefix on purpose: the browser needs it to subscribe, and
  // Next.js builds it into the client code, so it must be set BEFORE `pnpm build`. Client components
  // read process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY directly (they must not import this file). The
  // PRIVATE key never leaves the server.
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: z.string().trim().min(1).optional(),
  VAPID_PRIVATE_KEY: z.string().trim().min(1).optional(),
  // Who is sending, as the push service sees it: a mailto: or an https: address. Not shown to users.
  // (Safari refuses an https://localhost subject, so use a mailto: locally.)
  VAPID_SUBJECT: z
    .string()
    .trim()
    .refine(
      (value) => value.startsWith("mailto:") || value.startsWith("https://"),
      "VAPID_SUBJECT must start with mailto: or https://",
    )
    .optional(),
});

const envSchemaParse = envSchema.safeParse(process.env);

if (!envSchemaParse.success) {
  throw new Error(envSchemaParse.error.message);
}

export const env = envSchemaParse.data;
