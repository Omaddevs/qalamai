ALTER TABLE "donations" ADD COLUMN "reply" text;--> statement-breakpoint
ALTER TABLE "donations" ADD COLUMN "replied_at" timestamp with time zone;