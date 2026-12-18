// Background worker process: a separate, long-running process (Vercel functions cannot host it).
// It runs every queue worker of the app: the email worker, and the in-app and push notification workers.
// Run with: npm run worker:email   (needs a running Redis at REDIS_URL, and RESEND_API_KEY + EMAIL_FROM)
//
// `--conditions=react-server` in the npm script turns `server-only` imports into no-ops,
// the same way the seed script reuses server code.
import "dotenv/config";
import {
  startEmailDeadLetterCleanup,
  startEmailWorker,
} from "../src/features/email/server/email.worker";
import { processNotificationEmail } from "../src/features/notifications/server/notification-email.processor";
import {
  startInAppDeadLetterCleanup,
  startInAppWorker,
} from "../src/features/notifications/server/notification-in-app.worker";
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

// Finish the jobs in progress before exiting (Ctrl+C or a platform shutdown).
async function shutdown(signal: string) {
  console.log(`[workers] ${signal} received, closing workers…`);
  stopCleanup();
  stopInAppCleanup();
  stopPushCleanup();
  await Promise.all([worker.close(), inAppWorker.close(), pushWorker.close()]);
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
