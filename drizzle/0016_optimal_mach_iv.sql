ALTER TABLE "payments" DROP CONSTRAINT "payments_fee_setting_matches_kind";--> statement-breakpoint
ALTER TABLE "payments" DROP CONSTRAINT "payments_session_seat_has_no_fee";--> statement-breakpoint
ALTER TABLE "payments" ALTER COLUMN "platform_fee_setting_id" SET NOT NULL;