CREATE TABLE "audio_file" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"storage_key" text NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"duration_ms" integer,
	"status" text DEFAULT 'pending' NOT NULL,
	"peaks" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "audio_file_storage_key_unique" UNIQUE("storage_key"),
	CONSTRAINT "audio_file_status_check" CHECK ("audio_file"."status" in ('pending', 'ready')),
	CONSTRAINT "audio_file_ready_check" CHECK ("audio_file"."status" <> 'ready' or ("audio_file"."duration_ms" is not null and "audio_file"."peaks" is not null)),
	CONSTRAINT "audio_file_size_check" CHECK ("audio_file"."size_bytes" > 0 and "audio_file"."size_bytes" <= 52428800),
	CONSTRAINT "audio_file_duration_check" CHECK ("audio_file"."duration_ms" is null or "audio_file"."duration_ms" > 0),
	CONSTRAINT "audio_file_name_check" CHECK (char_length("audio_file"."file_name") between 1 and 255)
);
--> statement-breakpoint
ALTER TABLE "text_variant" ADD COLUMN "audio_file_id" uuid;--> statement-breakpoint
ALTER TABLE "audio_file" ADD CONSTRAINT "audio_file_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audio_file_user_id_status_idx" ON "audio_file" USING btree ("user_id","status");--> statement-breakpoint
ALTER TABLE "text_variant" ADD CONSTRAINT "text_variant_audio_file_id_audio_file_id_fk" FOREIGN KEY ("audio_file_id") REFERENCES "public"."audio_file"("id") ON DELETE set null ON UPDATE no action;