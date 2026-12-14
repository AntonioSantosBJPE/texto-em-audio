CREATE TABLE "listen" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"text_id" uuid NOT NULL,
	"variant_id" uuid,
	"phase" text NOT NULL,
	"source" text NOT NULL,
	"listened_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "listen_phase_check" CHECK ("listen"."phase" in ('new', 'unraveling', 'practicing', 'mastering', 'done')),
	CONSTRAINT "listen_source_check" CHECK ("listen"."source" in ('study', 'playlist'))
);
--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "default_playback_rate" double precision DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "listen" ADD CONSTRAINT "listen_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listen" ADD CONSTRAINT "listen_text_id_text_id_fk" FOREIGN KEY ("text_id") REFERENCES "public"."text"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listen" ADD CONSTRAINT "listen_variant_id_text_variant_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."text_variant"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "listen_user_id_text_id_idx" ON "listen" USING btree ("user_id","text_id");--> statement-breakpoint
CREATE INDEX "listen_text_id_idx" ON "listen" USING btree ("text_id");--> statement-breakpoint
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_playback_rate_check" CHECK ("user_settings"."default_playback_rate" in (0.5, 0.75, 0.9, 1, 1.25));