CREATE TABLE "goldfish_game" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"deck_id" text NOT NULL,
	"played_at" timestamp DEFAULT now() NOT NULL,
	"mulligans" integer NOT NULL,
	"turns" integer NOT NULL,
	"lands_by_turn" jsonb NOT NULL,
	"casts_by_turn" jsonb NOT NULL,
	"commander_casts" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "goldfish_game" ADD CONSTRAINT "goldfish_game_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goldfish_game" ADD CONSTRAINT "goldfish_game_deck_id_deck_id_fk" FOREIGN KEY ("deck_id") REFERENCES "public"."deck"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "goldfish_game_deck_idx" ON "goldfish_game" USING btree ("deck_id","user_id");