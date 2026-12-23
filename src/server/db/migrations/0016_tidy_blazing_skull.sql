ALTER TABLE "user_settings" ADD COLUMN "new_cards_per_day" integer DEFAULT 20 NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "reviews_per_day" integer DEFAULT 200 NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "new_card_order" text DEFAULT 'mixed' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "listening_cards" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "reading_cards" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_new_cards_check" CHECK ("user_settings"."new_cards_per_day" between 0 and 100 and "user_settings"."new_cards_per_day" % 5 = 0);--> statement-breakpoint
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_reviews_check" CHECK ("user_settings"."reviews_per_day" between 25 and 1000 and "user_settings"."reviews_per_day" % 25 = 0);--> statement-breakpoint
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_new_card_order_check" CHECK ("user_settings"."new_card_order" in ('mixed', 'last'));--> statement-breakpoint
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_card_types_check" CHECK ("user_settings"."listening_cards" or "user_settings"."reading_cards");