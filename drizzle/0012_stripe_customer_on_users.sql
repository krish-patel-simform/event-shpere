ALTER TABLE "user_profiles" DROP CONSTRAINT "user_profiles_stripe_customer_id_unique";--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "stripe_customer_id" text;--> statement-breakpoint
ALTER TABLE "user_profiles" DROP COLUMN "stripe_customer_id";--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_stripe_customer_id_unique" UNIQUE("stripe_customer_id");