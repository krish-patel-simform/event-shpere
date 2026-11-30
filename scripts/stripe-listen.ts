// Local Stripe webhooks: forwards Stripe's events to this app's webhook routes while you develop.
// Run with: pnpm stripe:listen   (in its own terminal, next to `pnpm dev`)
//
// It starts TWO Stripe CLI listeners, because one listener forwards to one URL only:
//   payments: payment_intent.succeeded / payment_failed / canceled, charge.refunded, refund.failed
//             -> /api/webhooks/stripe-payment
//   connect:  all thin events (organizer payout accounts)          -> /api/webhooks/stripe-connect
//
// It signs in with the app's OWN test key (STRIPE_SECRET_KEY from .env), not with the CLI's saved
// `stripe login`: that saved login is a revocable key that expires, and when it does every `stripe
// listen` dies with "403 Permission denied". Using the app's key also guarantees the listeners
// watch the same Stripe account the app charges on. The key goes to the CLI through its
// environment (STRIPE_API_KEY), never on the command line, so it is not visible in `ps`.
//
// Test mode only: a live key is refused, so live events can never reach a local server.
//
// The CLI receives the key, so it is NOT looked up through the PATH (a program planted in a folder
// other people can write to would get the key). It is searched in a short fixed list of folders
// (see stripe-cli-path.ts) and started by its full path; its own PATH is that same list. A CLI
// installed somewhere else: set STRIPE_CLI_PATH to its absolute path in .env.
import "dotenv/config";
import { spawn, type ChildProcess } from "node:child_process";
import { delimiter } from "node:path";
import { findStripeCli, trustedBinDirs } from "./stripe-cli-path";

const key = process.env.STRIPE_SECRET_KEY?.trim();
if (!key || !key.startsWith("sk_test_")) {
  console.error(
    "[stripe:listen] STRIPE_SECRET_KEY must be a TEST key (sk_test_…) in .env. Live keys are refused.",
  );
  process.exit(1);
}

const binDirs = trustedBinDirs();
const cli = findStripeCli({
  override: process.env.STRIPE_CLI_PATH,
  dirs: binDirs,
});
if (!cli) {
  console.error(
    `[stripe:listen] Could not find the Stripe CLI in ${binDirs.join(", ")}. Install it first (https://docs.stripe.com/stripe-cli), or set STRIPE_CLI_PATH in .env to its absolute path.`,
  );
  process.exit(1);
}

const base = `http://localhost:${process.env.PORT ?? "3000"}`;

const LISTENERS = [
  {
    name: "payments",
    args: [
      "listen",
      "--events",
      "payment_intent.succeeded,payment_intent.payment_failed,payment_intent.canceled,charge.refunded,refund.failed",
      "--forward-to",
      `${base}/api/webhooks/stripe-payment`,
    ],
  },
  {
    name: "connect",
    args: [
      "listen",
      "--all-thin",
      "--forward-to",
      `${base}/api/webhooks/stripe-connect`,
    ],
  },
] as const;

const children: ChildProcess[] = [];
let stopping = false;

/** Stops every listener once, then exits with `code`. */
function stop(code: number) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill("SIGTERM");
  // Give the listeners a moment to close their connections to Stripe.
  setTimeout(() => process.exit(code), 500);
}

/** Prints a listener's lines with its name in front, so the two streams can be told apart. */
function relay(name: string, stream: NodeJS.ReadableStream | null) {
  let pending = "";
  stream?.on("data", (chunk: Buffer) => {
    pending += chunk.toString();
    const lines = pending.split("\n");
    pending = lines.pop() ?? "";
    for (const line of lines) {
      if (line.trim()) console.log(`[${name}] ${line}`);
    }
  });
}

for (const listener of LISTENERS) {
  const child = spawn(cli, [...listener.args, "--skip-update"], {
    // Our own fixed PATH, never the inherited one.
    env: { ...process.env, PATH: binDirs.join(delimiter), STRIPE_API_KEY: key },
    stdio: ["ignore", "pipe", "pipe"],
  });
  children.push(child);
  relay(listener.name, child.stdout);
  relay(listener.name, child.stderr);

  child.on("error", () => {
    console.error(
      "[stripe:listen] Could not start the Stripe CLI. Install it first: https://docs.stripe.com/stripe-cli",
    );
    stop(1);
  });
  child.on("exit", (code, signal) => {
    if (stopping) return;
    console.error(
      `[stripe:listen] the ${listener.name} listener stopped (${signal ?? `exit ${code}`}). Stopping the other one too.`,
    );
    stop(code ?? 1);
  });
}

console.log(
  `[stripe:listen] forwarding to ${base}. Press Ctrl+C to stop both listeners.`,
);
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
