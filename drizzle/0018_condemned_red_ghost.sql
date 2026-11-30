CREATE TYPE "public"."refund_reason" AS ENUM('user_cancelled', 'organizer_cancelled');--> statement-breakpoint
CREATE TYPE "public"."refund_status" AS ENUM('pending', 'succeeded', 'failed');--> statement-breakpoint
ALTER TYPE "public"."payment_status" ADD VALUE 'partially_refunded';--> statement-breakpoint
CREATE TABLE "refunds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payment_id" uuid NOT NULL,
	"amount" integer NOT NULL,
	"reason" "refund_reason" NOT NULL,
	"status" "refund_status" DEFAULT 'pending' NOT NULL,
	"stripe_refund_id" text,
	"failure_reason" text,
	"refunded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "refunds_stripe_refund_id_unique" UNIQUE("stripe_refund_id"),
	CONSTRAINT "refunds_amount_positive" CHECK ("refunds"."amount" > 0),
	CONSTRAINT "refunds_refunded_at_matches_status" CHECK (("refunds"."status" = 'succeeded') = ("refunds"."refunded_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "payments" DROP CONSTRAINT "payments_paid_at_matches_status";--> statement-breakpoint
ALTER TABLE "payments" DROP CONSTRAINT "payments_refunded_status_matches_amount";--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "refunds_one_live_per_payment" ON "refunds" USING btree ("payment_id") WHERE "refunds"."status" IN ('pending', 'succeeded');--> statement-breakpoint
CREATE INDEX "refunds_status_created_at_idx" ON "refunds" USING btree ("status","created_at");--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_paid_at_matches_status" CHECK (("payments"."status"::text IN ('succeeded', 'partially_refunded', 'refunded')) = ("payments"."paid_at" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_refunded_status_matches_amount" CHECK (("payments"."status"::text <> 'refunded' OR "payments"."refunded_amount" = "payments"."total_amount")
        AND ("payments"."status"::text <> 'partially_refunded' OR ("payments"."refunded_amount" > 0 AND "payments"."refunded_amount" < "payments"."total_amount"))
        AND ("payments"."status"::text IN ('succeeded', 'partially_refunded', 'refunded') OR "payments"."refunded_amount" = 0));