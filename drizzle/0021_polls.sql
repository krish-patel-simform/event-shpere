CREATE TYPE "public"."poll_status" AS ENUM('draft', 'open', 'closed');--> statement-breakpoint
CREATE TYPE "public"."poll_type" AS ENUM('single_choice', 'multiple_choice');--> statement-breakpoint
CREATE TABLE "poll_options" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"poll_id" uuid NOT NULL,
	"label" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "poll_options_label_not_blank" CHECK (length(btrim("poll_options"."label")) > 0)
);
--> statement-breakpoint
CREATE TABLE "poll_votes" (
	"poll_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"option_id" uuid NOT NULL,
	"poll_type" "poll_type" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "poll_votes_poll_id_user_id_option_id_pk" PRIMARY KEY("poll_id","user_id","option_id")
);
--> statement-breakpoint
CREATE TABLE "polls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"question" text NOT NULL,
	"type" "poll_type" DEFAULT 'single_choice' NOT NULL,
	"status" "poll_status" DEFAULT 'draft' NOT NULL,
	"show_results" boolean DEFAULT false NOT NULL,
	"opened_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "polls_status_matches_times" CHECK (("polls"."status" = 'draft' AND "polls"."opened_at" IS NULL AND "polls"."closed_at" IS NULL)
        OR ("polls"."status" = 'open' AND "polls"."opened_at" IS NOT NULL AND "polls"."closed_at" IS NULL)
        OR ("polls"."status" = 'closed' AND "polls"."opened_at" IS NOT NULL AND "polls"."closed_at" IS NOT NULL AND "polls"."closed_at" >= "polls"."opened_at")),
	CONSTRAINT "polls_question_not_blank" CHECK (length(btrim("polls"."question")) > 0)
);
--> statement-breakpoint
-- Hand-moved above the foreign keys (drizzle-kit put them last): poll_votes' composite foreign
-- keys need these two unique indexes to exist first.
CREATE UNIQUE INDEX "poll_options_id_poll_unique" ON "poll_options" USING btree ("id","poll_id");--> statement-breakpoint
CREATE UNIQUE INDEX "polls_id_type_unique" ON "polls" USING btree ("id","type");--> statement-breakpoint
ALTER TABLE "poll_options" ADD CONSTRAINT "poll_options_poll_id_polls_id_fk" FOREIGN KEY ("poll_id") REFERENCES "public"."polls"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poll_votes" ADD CONSTRAINT "poll_votes_poll_id_polls_id_fk" FOREIGN KEY ("poll_id") REFERENCES "public"."polls"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poll_votes" ADD CONSTRAINT "poll_votes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poll_votes" ADD CONSTRAINT "poll_votes_option_in_poll_fk" FOREIGN KEY ("option_id","poll_id") REFERENCES "public"."poll_options"("id","poll_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poll_votes" ADD CONSTRAINT "poll_votes_poll_type_fk" FOREIGN KEY ("poll_id","poll_type") REFERENCES "public"."polls"("id","type") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "polls" ADD CONSTRAINT "polls_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "polls" ADD CONSTRAINT "polls_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "poll_options_poll_label_unique" ON "poll_options" USING btree ("poll_id",lower("label"));--> statement-breakpoint
CREATE UNIQUE INDEX "poll_votes_single_choice_unique" ON "poll_votes" USING btree ("poll_id","user_id") WHERE "poll_votes"."poll_type" = 'single_choice';--> statement-breakpoint
CREATE INDEX "poll_votes_option_idx" ON "poll_votes" USING btree ("option_id");--> statement-breakpoint
CREATE INDEX "poll_votes_user_idx" ON "poll_votes" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "polls_session_status_idx" ON "polls" USING btree ("session_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "polls_one_open_per_session" ON "polls" USING btree ("session_id") WHERE "polls"."status" = 'open';