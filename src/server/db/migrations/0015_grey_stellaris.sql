CREATE TABLE "card_review" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"card_id" uuid,
	"text_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"rating" smallint NOT NULL,
	"round" integer,
	"reviewed_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "card_review_card_id_round_unique" UNIQUE("card_id","round"),
	CONSTRAINT "card_review_kind_check" CHECK ("card_review"."kind" in ('listening', 'reading')),
	CONSTRAINT "card_review_rating_check" CHECK ("card_review"."rating" between 1 and 4)
);
--> statement-breakpoint
ALTER TABLE "study_session" DROP CONSTRAINT "study_session_mode_check";--> statement-breakpoint
ALTER TABLE "study_session" ALTER COLUMN "text_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "card" ADD COLUMN "due_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "card" ADD COLUMN "last_review_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "card" ADD COLUMN "stability" double precision DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "card" ADD COLUMN "difficulty" double precision DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "card" ADD COLUMN "state" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "card" ADD COLUMN "learning_step" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "card" ADD COLUMN "scheduled_days" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "card" ADD COLUMN "reps" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "card" ADD COLUMN "lapses" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "card_review" ADD CONSTRAINT "card_review_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_review" ADD CONSTRAINT "card_review_card_id_card_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."card"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_review" ADD CONSTRAINT "card_review_text_id_text_id_fk" FOREIGN KEY ("text_id") REFERENCES "public"."text"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "card_review_user_id_reviewed_at_idx" ON "card_review" USING btree ("user_id","reviewed_at");--> statement-breakpoint
CREATE INDEX "card_review_text_id_idx" ON "card_review" USING btree ("text_id");--> statement-breakpoint
CREATE INDEX "card_user_id_due_at_idx" ON "card" USING btree ("user_id","due_at");--> statement-breakpoint
ALTER TABLE "card" ADD CONSTRAINT "card_schedule_check" CHECK (("card"."reps" = 0) = ("card"."due_at" is null) and ("card"."reps" = 0) = ("card"."last_review_at" is null));--> statement-breakpoint
ALTER TABLE "study_session" ADD CONSTRAINT "study_session_cards_text_check" CHECK (("study_session"."mode" = 'cards') = ("study_session"."text_id" is null));--> statement-breakpoint
ALTER TABLE "study_session" ADD CONSTRAINT "study_session_cards_variant_check" CHECK ("study_session"."mode" <> 'cards' or "study_session"."variant_id" is null);--> statement-breakpoint
ALTER TABLE "study_session" ADD CONSTRAINT "study_session_mode_check" CHECK ("study_session"."mode" in ('unravel', 'practice', 'master', 'playlist', 'cards'));