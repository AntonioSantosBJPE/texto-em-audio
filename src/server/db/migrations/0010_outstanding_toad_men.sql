CREATE TABLE "phase_change" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"text_id" uuid NOT NULL,
	"from_phase" text NOT NULL,
	"to_phase" text NOT NULL,
	"self_assessment" smallint,
	"changed_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "phase_change_from_phase_check" CHECK ("phase_change"."from_phase" in ('new', 'unraveling', 'practicing', 'mastering', 'done')),
	CONSTRAINT "phase_change_to_phase_check" CHECK ("phase_change"."to_phase" in ('new', 'unraveling', 'practicing', 'mastering', 'done')),
	CONSTRAINT "phase_change_self_assessment_check" CHECK ("phase_change"."self_assessment" in (60, 80, 95)),
	CONSTRAINT "phase_change_different_check" CHECK ("phase_change"."from_phase" <> "phase_change"."to_phase"),
	CONSTRAINT "phase_change_not_to_new_check" CHECK ("phase_change"."to_phase" <> 'new'),
	CONSTRAINT "phase_change_assessment_rule_check" CHECK ((("phase_change"."from_phase" = 'new' and "phase_change"."to_phase" = 'unraveling') = ("phase_change"."self_assessment" is null)))
);
--> statement-breakpoint
ALTER TABLE "phase_change" ADD CONSTRAINT "phase_change_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_change" ADD CONSTRAINT "phase_change_text_id_text_id_fk" FOREIGN KEY ("text_id") REFERENCES "public"."text"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "phase_change_user_id_text_id_idx" ON "phase_change" USING btree ("user_id","text_id");--> statement-breakpoint
CREATE INDEX "phase_change_text_id_idx" ON "phase_change" USING btree ("text_id");