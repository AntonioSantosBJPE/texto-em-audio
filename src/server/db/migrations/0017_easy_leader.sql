CREATE TABLE "word" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"language" text NOT NULL,
	"term" text NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"base_word_id" uuid,
	"meaning" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"grouped" boolean GENERATED ALWAYS AS (base_word_id is not null) STORED,
	"base_grouped" boolean GENERATED ALWAYS AS (false) STORED,
	CONSTRAINT "word_user_id_language_term_unique" UNIQUE("user_id","language","term"),
	CONSTRAINT "word_id_user_id_language_grouped_unique" UNIQUE("id","user_id","language","grouped"),
	CONSTRAINT "word_base_not_self_check" CHECK ("word"."base_word_id" <> "word"."id"),
	CONSTRAINT "word_status_check" CHECK ("word"."status" in ('new', 'learning', 'known', 'ignored')),
	CONSTRAINT "word_meaning_check" CHECK (char_length("word"."meaning") <= 200),
	CONSTRAINT "word_note_check" CHECK (char_length("word"."note") <= 2000)
);
--> statement-breakpoint
CREATE TABLE "word_occurrence" (
	"sentence_id" uuid NOT NULL,
	"word_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"text_id" uuid NOT NULL,
	"times" integer NOT NULL,
	CONSTRAINT "word_occurrence_sentence_id_word_id_pk" PRIMARY KEY("sentence_id","word_id")
);
--> statement-breakpoint
CREATE TABLE "word_status_change" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"word_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"from_status" text NOT NULL,
	"to_status" text NOT NULL,
	"base_word_id" uuid,
	"source" text NOT NULL,
	"changed_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "word_status_change_kind_check" CHECK ("word_status_change"."kind" in ('status', 'group', 'ungroup')),
	CONSTRAINT "word_status_change_from_check" CHECK ("word_status_change"."from_status" in ('new', 'learning', 'known', 'ignored')),
	CONSTRAINT "word_status_change_to_check" CHECK ("word_status_change"."to_status" in ('new', 'learning', 'known', 'ignored')),
	CONSTRAINT "word_status_change_base_check" CHECK (("word_status_change"."kind" = 'status') = ("word_status_change"."base_word_id" is null)),
	CONSTRAINT "word_status_change_source_check" CHECK ("word_status_change"."source" in ('triage', 'reading', 'words'))
);
--> statement-breakpoint
ALTER TABLE "text" ADD COLUMN "words_synced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "word" ADD CONSTRAINT "word_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "word" ADD CONSTRAINT "word_base_fk" FOREIGN KEY ("base_word_id","user_id","language","base_grouped") REFERENCES "public"."word"("id","user_id","language","grouped") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "word_occurrence" ADD CONSTRAINT "word_occurrence_sentence_id_sentence_id_fk" FOREIGN KEY ("sentence_id") REFERENCES "public"."sentence"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "word_occurrence" ADD CONSTRAINT "word_occurrence_word_id_word_id_fk" FOREIGN KEY ("word_id") REFERENCES "public"."word"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "word_occurrence" ADD CONSTRAINT "word_occurrence_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "word_occurrence" ADD CONSTRAINT "word_occurrence_text_id_text_id_fk" FOREIGN KEY ("text_id") REFERENCES "public"."text"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "word_status_change" ADD CONSTRAINT "word_status_change_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "word_status_change" ADD CONSTRAINT "word_status_change_word_id_word_id_fk" FOREIGN KEY ("word_id") REFERENCES "public"."word"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "word_status_change" ADD CONSTRAINT "word_status_change_base_word_id_word_id_fk" FOREIGN KEY ("base_word_id") REFERENCES "public"."word"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "word_base_idx" ON "word" USING btree ("base_word_id","user_id","language","base_grouped");--> statement-breakpoint
CREATE INDEX "word_occurrence_word_id_idx" ON "word_occurrence" USING btree ("word_id");--> statement-breakpoint
CREATE INDEX "word_occurrence_text_id_idx" ON "word_occurrence" USING btree ("text_id");--> statement-breakpoint
CREATE INDEX "word_status_change_word_id_changed_at_idx" ON "word_status_change" USING btree ("word_id","changed_at");--> statement-breakpoint
CREATE INDEX "word_status_change_user_id_changed_at_idx" ON "word_status_change" USING btree ("user_id","changed_at");--> statement-breakpoint
CREATE INDEX "word_status_change_base_word_id_idx" ON "word_status_change" USING btree ("base_word_id");