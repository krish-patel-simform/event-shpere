ALTER TABLE "polls" DROP CONSTRAINT "polls_status_matches_times";--> statement-breakpoint
DROP INDEX "polls_one_open_per_session";--> statement-breakpoint
CREATE INDEX "polls_open_due_idx" ON "polls" USING btree ("closed_at") WHERE "polls"."status" = 'open' AND "polls"."closed_at" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "polls" ADD CONSTRAINT "polls_status_matches_times" CHECK (("polls"."status" = 'draft' AND "polls"."opened_at" IS NULL AND "polls"."closed_at" IS NULL)
        OR ("polls"."status" = 'open' AND "polls"."opened_at" IS NOT NULL AND ("polls"."closed_at" IS NULL OR "polls"."closed_at" > "polls"."opened_at"))
        OR ("polls"."status" = 'closed' AND "polls"."opened_at" IS NOT NULL AND "polls"."closed_at" IS NOT NULL AND "polls"."closed_at" >= "polls"."opened_at"));