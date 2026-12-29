CREATE TABLE "unravel_position" (
	"variant_id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"sentence_id" uuid,
	"seen_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "unravel_position" ADD CONSTRAINT "unravel_position_variant_id_text_variant_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."text_variant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unravel_position" ADD CONSTRAINT "unravel_position_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unravel_position" ADD CONSTRAINT "unravel_position_sentence_id_sentence_id_fk" FOREIGN KEY ("sentence_id") REFERENCES "public"."sentence"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "unravel_position_sentence_id_idx" ON "unravel_position" USING btree ("sentence_id");