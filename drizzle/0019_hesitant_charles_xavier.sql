ALTER TABLE "events" ALTER COLUMN "currency" SET DEFAULT 'USD';--> statement-breakpoint
ALTER TABLE "platform_fee_settings" ALTER COLUMN "currency" SET DEFAULT 'USD';--> statement-breakpoint
-- The Stripe account is a US one, so everything is priced in USD. This is a label change, not a
-- conversion: the amounts stay as they are. Payments are NOT touched: the ones that already went
-- through were really charged in INR on Stripe, and an open INR payment keeps its INR intent.
UPDATE "events" SET "currency" = 'USD' WHERE "currency" = 'INR';--> statement-breakpoint
UPDATE "platform_fee_settings" AS "inr" SET "currency" = 'USD'
WHERE "inr"."currency" = 'INR'
  AND NOT EXISTS (
    SELECT 1 FROM "platform_fee_settings" AS "usd"
    WHERE "usd"."currency" = 'USD' AND "usd"."effective_from" = "inr"."effective_from"
  );
