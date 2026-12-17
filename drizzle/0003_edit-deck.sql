CREATE TABLE "autocomplete_usage" (
	"user_id" text NOT NULL,
	"minute" text NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "autocomplete_usage_user_id_minute_pk" PRIMARY KEY("user_id","minute")
);
--> statement-breakpoint
ALTER TABLE "deck" ADD COLUMN "cards_changed_at" timestamp;--> statement-breakpoint
ALTER TABLE "autocomplete_usage" ADD CONSTRAINT "autocomplete_usage_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;