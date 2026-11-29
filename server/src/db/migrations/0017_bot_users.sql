CREATE TABLE "bot_users" (
	"telegram_id" text PRIMARY KEY NOT NULL,
	"user_id" text,
	"lang" text,
	"first_name" text DEFAULT '' NOT NULL,
	"username" text,
	"ref_code" text,
	"is_admin" boolean DEFAULT false NOT NULL,
	"blocked_at" timestamp with time zone,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bot_users" ADD CONSTRAINT "bot_users_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bot_users_user_idx" ON "bot_users" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "bot_users_created_idx" ON "bot_users" USING btree ("created_at");