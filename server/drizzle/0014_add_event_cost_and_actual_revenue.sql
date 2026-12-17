-- 0013 was committed empty, so databases that ran it never got these columns. IF NOT EXISTS
-- is for databases where they were added by hand.
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "cost" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "actual_revenue" numeric(10, 2);
