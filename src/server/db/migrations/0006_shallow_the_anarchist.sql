ALTER TABLE "sentence" ADD COLUMN "start_ms" integer;--> statement-breakpoint
ALTER TABLE "sentence" ADD COLUMN "end_ms" integer;--> statement-breakpoint
ALTER TABLE "sentence" ADD CONSTRAINT "sentence_timing_check" CHECK (("sentence"."start_ms" is null and "sentence"."end_ms" is null) or ("sentence"."start_ms" >= 0 and "sentence"."start_ms" < "sentence"."end_ms"));