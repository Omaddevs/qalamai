CREATE TABLE "donations" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text,
	"name" text,
	"message" text,
	"public" boolean DEFAULT true NOT NULL,
	"amount" integer NOT NULL,
	"method" text NOT NULL,
	"receipt_key" text NOT NULL,
	"receipt_mime" text NOT NULL,
	"receipt_size" integer NOT NULL,
	"receipt_hash" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"reason" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "donations" ADD CONSTRAINT "donations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "donations_status_idx" ON "donations" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "donations_user_idx" ON "donations" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "donations_hash_idx" ON "donations" USING btree ("receipt_hash");