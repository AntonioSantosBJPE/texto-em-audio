CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
ALTER TABLE "sentence" ADD COLUMN "original_search" text GENERATED ALWAYS AS (translate(btrim(regexp_replace(lower(regexp_replace(normalize((original), NFD), '[\u0300-\u036f]', '', 'g')), '\s+', ' ', 'g')), '’‘“”', '''''""')) STORED;--> statement-breakpoint
ALTER TABLE "text" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "text" ADD COLUMN "title_search" text GENERATED ALWAYS AS (translate(btrim(regexp_replace(lower(regexp_replace(normalize((title), NFD), '[\u0300-\u036f]', '', 'g')), '\s+', ' ', 'g')), '’‘“”', '''''""')) STORED;--> statement-breakpoint
CREATE INDEX "sentence_original_search_trgm_idx" ON "sentence" USING gin ("original_search" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "text_title_search_trgm_idx" ON "text" USING gin ("title_search" gin_trgm_ops);