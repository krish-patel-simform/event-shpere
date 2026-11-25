ALTER TABLE "organizer_payout_accounts" DROP CONSTRAINT "organizer_payout_accounts_organizer_id_unique";--> statement-breakpoint
ALTER TABLE "organizer_payout_accounts" ADD COLUMN "closed_at" timestamp with time zone;--> statement-breakpoint
-- Until now disconnected_at meant "closed on Stripe". That is closed_at now; disconnected_at is a reversible pause.
UPDATE "organizer_payout_accounts" SET "closed_at" = "disconnected_at", "disconnected_at" = NULL WHERE "disconnected_at" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "organizer_payout_accounts_one_open_per_organizer" ON "organizer_payout_accounts" USING btree ("organizer_id") WHERE "organizer_payout_accounts"."closed_at" is null;