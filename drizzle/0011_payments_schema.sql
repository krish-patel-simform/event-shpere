CREATE TYPE "public"."payment_kind" AS ENUM('event_ticket', 'session_seat');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('pending', 'succeeded', 'cancelled', 'refunded');--> statement-breakpoint
ALTER TYPE "public"."registration_status" ADD VALUE 'pending_payment';--> statement-breakpoint
CREATE TABLE "organizer_payout_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organizer_id" uuid NOT NULL,
	"stripe_account_id" text NOT NULL,
	"details_submitted" boolean DEFAULT false NOT NULL,
	"charges_enabled" boolean DEFAULT false NOT NULL,
	"payouts_enabled" boolean DEFAULT false NOT NULL,
	"disabled_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organizer_payout_accounts_organizer_id_unique" UNIQUE("organizer_id"),
	CONSTRAINT "organizer_payout_accounts_stripe_account_id_unique" UNIQUE("stripe_account_id")
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"organizer_id" uuid NOT NULL,
	"kind" "payment_kind" NOT NULL,
	"event_registration_id" uuid,
	"session_registration_id" uuid,
	"item_amount" integer NOT NULL,
	"platform_fee_setting_id" uuid,
	"platform_fee_amount" integer DEFAULT 0 NOT NULL,
	"total_amount" integer GENERATED ALWAYS AS (item_amount + platform_fee_amount) STORED NOT NULL,
	"currency" varchar(3) NOT NULL,
	"stripe_payment_intent_id" text,
	"status" "payment_status" DEFAULT 'pending' NOT NULL,
	"failure_reason" text,
	"refunded_amount" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payments_stripe_payment_intent_id_unique" UNIQUE("stripe_payment_intent_id"),
	CONSTRAINT "payments_kind_matches_registration" CHECK (("payments"."kind" = 'event_ticket' AND "payments"."event_registration_id" IS NOT NULL AND "payments"."session_registration_id" IS NULL)
        OR ("payments"."kind" = 'session_seat' AND "payments"."session_registration_id" IS NOT NULL AND "payments"."event_registration_id" IS NULL)),
	CONSTRAINT "payments_item_amount_positive" CHECK ("payments"."item_amount" > 0),
	CONSTRAINT "payments_fee_non_negative" CHECK ("payments"."platform_fee_amount" >= 0),
	CONSTRAINT "payments_fee_setting_matches_kind" CHECK (("payments"."kind" = 'event_ticket') = ("payments"."platform_fee_setting_id" IS NOT NULL)),
	CONSTRAINT "payments_session_seat_has_no_fee" CHECK ("payments"."kind" <> 'session_seat' OR "payments"."platform_fee_amount" = 0),
	CONSTRAINT "payments_currency_three_letters" CHECK ("payments"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "payments_refunded_within_total" CHECK ("payments"."refunded_amount" >= 0 AND "payments"."refunded_amount" <= "payments"."total_amount"),
	CONSTRAINT "payments_paid_at_matches_status" CHECK (("payments"."status" IN ('succeeded', 'refunded')) = ("payments"."paid_at" IS NOT NULL)),
	CONSTRAINT "payments_refunded_status_matches_amount" CHECK (("payments"."status" <> 'refunded' OR "payments"."refunded_amount" = "payments"."total_amount")
        AND ("payments"."status" IN ('succeeded', 'refunded') OR "payments"."refunded_amount" = 0))
);
--> statement-breakpoint
CREATE TABLE "platform_fee_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"currency" varchar(3) DEFAULT 'INR' NOT NULL,
	"fee_amount" integer NOT NULL,
	"effective_from" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_fee_settings_currency_effective_from_unique" UNIQUE("currency","effective_from"),
	CONSTRAINT "platform_fee_settings_id_fee_amount_unique" UNIQUE("id","fee_amount"),
	CONSTRAINT "platform_fee_settings_fee_non_negative" CHECK ("platform_fee_settings"."fee_amount" >= 0),
	CONSTRAINT "platform_fee_settings_currency_three_letters" CHECK ("platform_fee_settings"."currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
CREATE TABLE "stripe_webhook_events" (
	"id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "stripe_customer_id" text;--> statement-breakpoint
ALTER TABLE "organizer_payout_accounts" ADD CONSTRAINT "organizer_payout_accounts_organizer_id_organizer_profiles_id_fk" FOREIGN KEY ("organizer_id") REFERENCES "public"."organizer_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_organizer_id_organizer_profiles_id_fk" FOREIGN KEY ("organizer_id") REFERENCES "public"."organizer_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_event_registration_id_event_registrations_id_fk" FOREIGN KEY ("event_registration_id") REFERENCES "public"."event_registrations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_session_registration_id_session_registrations_id_fk" FOREIGN KEY ("session_registration_id") REFERENCES "public"."session_registrations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_fee_setting_fk" FOREIGN KEY ("platform_fee_setting_id","platform_fee_amount") REFERENCES "public"."platform_fee_settings"("id","fee_amount") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_fee_settings" ADD CONSTRAINT "platform_fee_settings_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payments_event_registration_pending_unique" ON "payments" USING btree ("event_registration_id") WHERE "payments"."status" = 'pending';--> statement-breakpoint
CREATE UNIQUE INDEX "payments_session_registration_pending_unique" ON "payments" USING btree ("session_registration_id") WHERE "payments"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "payments_organizer_status_idx" ON "payments" USING btree ("organizer_id","status");--> statement-breakpoint
CREATE INDEX "payments_status_expires_at_idx" ON "payments" USING btree ("status","expires_at");--> statement-breakpoint
CREATE INDEX "payments_user_idx" ON "payments" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "payments_event_registration_idx" ON "payments" USING btree ("event_registration_id");--> statement-breakpoint
CREATE INDEX "payments_session_registration_idx" ON "payments" USING btree ("session_registration_id");--> statement-breakpoint
CREATE INDEX "payments_platform_fee_setting_idx" ON "payments" USING btree ("platform_fee_setting_id");--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_stripe_customer_id_unique" UNIQUE("stripe_customer_id");