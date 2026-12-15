-- CampaignV4 calls the campaign's owner its creator, and its pool can be closed for good.
ALTER TABLE "campaigns" RENAME COLUMN "angel" TO "creator";--> statement-breakpoint
ALTER TABLE "campaigns" ADD COLUMN "pool_closed" boolean DEFAULT false NOT NULL;
