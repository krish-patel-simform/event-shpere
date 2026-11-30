CREATE TYPE "public"."ticket_kind" AS ENUM('standard', 'complimentary');--> statement-breakpoint
ALTER TABLE "event_registrations" ADD COLUMN "ticket_kind" "ticket_kind" DEFAULT 'standard' NOT NULL;--> statement-breakpoint
-- Old rows: on a paid event the only way to hold a ticket without a payment is a speaker's complimentary one.
UPDATE "event_registrations" AS er SET "ticket_kind" = 'complimentary' FROM "events" AS e WHERE e."id" = er."event_id" AND e."ticket_price" > 0 AND NOT EXISTS (SELECT 1 FROM "payments" AS p WHERE p."event_registration_id" = er."id");