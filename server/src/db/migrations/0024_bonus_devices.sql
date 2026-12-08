CREATE TABLE "signup_devices" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"key" text NOT NULL,
	"user_id" text NOT NULL,
	"bonus" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "signup_devices" ADD CONSTRAINT "signup_devices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "signup_devices_uq" ON "signup_devices" USING btree ("kind","key","user_id");--> statement-breakpoint
CREATE INDEX "signup_devices_key_idx" ON "signup_devices" USING btree ("kind","key","created_at");