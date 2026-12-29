ALTER TABLE "card_review" DROP CONSTRAINT "card_review_card_id_round_unique";--> statement-breakpoint
ALTER TABLE "card_review" ADD COLUMN "undone_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "card_review" ADD COLUMN "previous_state" jsonb;--> statement-breakpoint
CREATE UNIQUE INDEX "card_review_card_id_round_unique" ON "card_review" USING btree ("card_id","round") WHERE "card_review"."undone_at" is null;--> statement-breakpoint
CREATE INDEX "card_review_card_id_idx" ON "card_review" USING btree ("card_id");--> statement-breakpoint
ALTER TABLE "card_review" ADD CONSTRAINT "card_review_previous_state_check" CHECK ("card_review"."round" is not null or "card_review"."previous_state" is null);--> statement-breakpoint
CREATE VIEW "public"."card_review_counted" AS (select "id", "user_id", "card_id", "text_id", "kind", "rating", "round", "reviewed_at", "received_at", "undone_at", "previous_state" from "card_review" where "card_review"."undone_at" is null);