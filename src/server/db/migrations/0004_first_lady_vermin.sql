ALTER TABLE "sentence" ADD COLUMN "translation" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "sentence" ADD COLUMN "note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "text_variant" ADD COLUMN "full_translation" text DEFAULT '' NOT NULL;