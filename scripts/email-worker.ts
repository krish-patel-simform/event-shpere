// Background worker process: a separate, long-running process (Vercel functions cannot host it).
// It runs every queue worker of the app: the email worker, and the in-app and push notification workers.
// Run with: pnpm worker:email   (needs a running Redis at REDIS_URL, and RESEND_API_KEY + EMAIL_FROM)
// On a host that needs an open port (a free Render web service) it also serves a health check on $PORT.
//
// `--conditions=react-server` in the npm script turns `server-only` imports into no-ops,
// the same way the seed script reuses server code.
import "dotenv/config";
import { createServer } from "node:http";
import {
  startEmailDeadLetterCleanup,
  startEmailWorker,
} from "../src/features/email/server/email.worker";
import { processNotificationEmail } from "../src/features/notifications/server/notification-email.processor";
import {
  startInAppDeadLetterCleanup,
  startInAppWorker,
} from "../src/features/notifications/server/notification-in-app.worker";
import { startNotificationSweeper } from "../src/features/notifications/server/notification-sweeper";
import {
  startPushDeadLetterCleanup,
  startPushWorker,
} from "../src/features/notifications/server/notification-push.worker";

// The email worker sends the emails of notifications too (an urgent announcement). The email
// feature does not import notifications, so the handler is passed in here.
const worker = startEmailWorker({
  notificationEmail: async (notificationId) => {
    const outcome = await processNotificationEmail(notificationId);
    // Ids and a fixed word only: never the address or the text.
    console.log(`[email] notification email ${notificationId}: ${outcome}`);
  },
});
const stopCleanup = startEmailDeadLetterCleanup();
console.log("[email] worker started, waiting for jobs…");

const inAppWorker = startInAppWorker();
const stopInAppCleanup = startInAppDeadLetterCleanup();
console.log("[notifications] in-app worker started, waiting for jobs…");

const pushWorker = startPushWorker();
const stopPushCleanup = startPushDeadLetterCleanup();
console.log("[notifications] push worker started, waiting for jobs…");

// The safety net: re-queues a push or an email whose job was never queued (Redis was down when
// the notification was created). Runs now and then every few minutes.
const stopSweeper = startNotificationSweeper();
console.log("[notifications] sweeper started");

// A free Render *web service* must listen on $PORT or the deploy is marked failed, and it spins
// down after 15 minutes without inbound HTTP traffic. So when PORT is set (Render sets it; locally
// it is not), answer 200 "ok" to anyone: the platform's check and an uptime pinger use it.
// The workers never use this port (they talk to Redis). It answers a fixed word only: the URL is
// public, so no stats, no env, nothing about the queues.
const healthServer = process.env.PORT
  ? createServer((_request, response) => {
      response.writeHead(200, { "Content-Type": "text/plain" });
      response.end("ok");
    }).listen(Number(process.env.PORT), () =>
      console.log(`[workers] health port ${process.env.PORT} listening`),
    )
  : null;

// Finish the jobs in progress before exiting (Ctrl+C or a platform shutdown).
async function shutdown(signal: string) {
  console.log(`[workers] ${signal} received, closing workers…`);
  healthServer?.close();
  stopCleanup();
  stopInAppCleanup();
  stopPushCleanup();
  stopSweeper();
  await Promise.all([worker.close(), inAppWorker.close(), pushWorker.close()]);
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
