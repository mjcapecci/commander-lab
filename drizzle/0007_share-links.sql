ALTER TABLE "deck" ADD COLUMN "share_token" text;--> statement-breakpoint
CREATE UNIQUE INDEX "deck_share_token_idx" ON "deck" USING btree ("share_token");