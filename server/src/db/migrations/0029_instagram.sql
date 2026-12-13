CREATE TABLE "ig_accounts" (
	"id" text PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"name" text,
	"picture_url" text,
	"account_type" text,
	"token_enc" text NOT NULL,
	"token_expires_at" timestamp with time zone,
	"subscribed" boolean DEFAULT false NOT NULL,
	"last_event_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"refreshed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "ig_rules" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"name" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"triggers" jsonb NOT NULL,
	"match" text DEFAULT 'keywords' NOT NULL,
	"keywords" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"exact" boolean DEFAULT false NOT NULL,
	"media_scope" text DEFAULT 'all' NOT NULL,
	"media_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"follow_check" boolean DEFAULT false NOT NULL,
	"steps" jsonb NOT NULL,
	"comment_replies" jsonb NOT NULL,
	"reminder" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ig_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"rule_id" text NOT NULL,
	"account_id" text NOT NULL,
	"ig_user_id" text NOT NULL,
	"username" text,
	"source" text NOT NULL,
	"comment_id" text,
	"media_id" text,
	"text" text,
	"stage" text NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"opened_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"clicked_at" timestamp with time zone,
	"reminded_at" timestamp with time zone,
	"last_user_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "ig_rules" ADD CONSTRAINT "ig_rules_account_id_ig_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."ig_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ig_runs" ADD CONSTRAINT "ig_runs_rule_id_ig_rules_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."ig_rules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ig_rules_account_idx" ON "ig_rules" USING btree ("account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ig_runs_comment_uq" ON "ig_runs" USING btree ("comment_id");--> statement-breakpoint
CREATE INDEX "ig_runs_rule_idx" ON "ig_runs" USING btree ("rule_id","created_at");--> statement-breakpoint
CREATE INDEX "ig_runs_user_idx" ON "ig_runs" USING btree ("account_id","ig_user_id","created_at");--> statement-breakpoint
CREATE INDEX "ig_runs_remind_idx" ON "ig_runs" USING btree ("stage","sent_at");