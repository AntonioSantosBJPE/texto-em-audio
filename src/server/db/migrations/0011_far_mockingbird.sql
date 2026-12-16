CREATE TABLE "study_session" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"text_id" uuid NOT NULL,
	"variant_id" uuid,
	"mode" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone NOT NULL,
	"active_seconds" integer NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "study_session_mode_check" CHECK ("study_session"."mode" in ('unravel', 'practice', 'master')),
	CONSTRAINT "study_session_active_seconds_check" CHECK ("study_session"."active_seconds" >= 0),
	CONSTRAINT "study_session_ended_after_started_check" CHECK ("study_session"."ended_at" >= "study_session"."started_at")
);
--> statement-breakpoint
ALTER TABLE "study_session" ADD CONSTRAINT "study_session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_session" ADD CONSTRAINT "study_session_text_id_text_id_fk" FOREIGN KEY ("text_id") REFERENCES "public"."text"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_session" ADD CONSTRAINT "study_session_variant_id_text_variant_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."text_variant"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "study_session_user_id_started_at_idx" ON "study_session" USING btree ("user_id","started_at");--> statement-breakpoint
CREATE INDEX "study_session_text_id_idx" ON "study_session" USING btree ("text_id");