CREATE TABLE "originality_reports" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"lang" text DEFAULT 'uz' NOT NULL,
	"options" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"words" integer DEFAULT 0 NOT NULL,
	"input" text,
	"result" jsonb,
	"score" integer,
	"progress" integer DEFAULT 0 NOT NULL,
	"stage" text,
	"cost" integer DEFAULT 0 NOT NULL,
	"free" boolean DEFAULT false NOT NULL,
	"refunded" boolean DEFAULT false NOT NULL,
	"error_code" text,
	"provider" text,
	"model" text,
	"queries" integer DEFAULT 0 NOT NULL,
	"tokens_in" integer DEFAULT 0 NOT NULL,
	"tokens_out" integer DEFAULT 0 NOT NULL,
	"api_cost_micros" integer DEFAULT 0 NOT NULL,
	"duration_ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "originality_reports" ADD CONSTRAINT "originality_reports_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "originality_user_idx" ON "originality_reports" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "originality_kind_idx" ON "originality_reports" USING btree ("kind","created_at");--> statement-breakpoint
CREATE INDEX "originality_status_idx" ON "originality_reports" USING btree ("status");--> statement-breakpoint
CREATE INDEX "originality_expires_idx" ON "originality_reports" USING btree ("expires_at");