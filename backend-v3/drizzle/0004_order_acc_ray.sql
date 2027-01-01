-- An order ends with the next payout to its cohort, so its maker signs the payout counter as well. Orders from before
-- have none, and the contract takes none of them any more. They keep their rows, and leave the book.
ALTER TABLE "orders" ADD COLUMN "acc_ray" numeric(78,0) DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE "orders" SET "status" = 'invalidated' WHERE "status" = 'open';--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "acc_ray" DROP DEFAULT;
