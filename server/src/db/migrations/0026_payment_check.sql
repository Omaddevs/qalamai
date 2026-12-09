ALTER TABLE "payment_orders" ADD COLUMN "pay_amount" integer;--> statement-breakpoint
ALTER TABLE "payment_orders" ADD COLUMN "receipt_hash" text;--> statement-breakpoint
ALTER TABLE "payment_orders" ADD COLUMN "receipt_tx" text;--> statement-breakpoint
ALTER TABLE "payment_orders" ADD COLUMN "check" jsonb;--> statement-breakpoint
ALTER TABLE "payment_orders" ADD COLUMN "ordered" jsonb;--> statement-breakpoint
ALTER TABLE "payment_orders" ADD COLUMN "paid" integer;--> statement-breakpoint
ALTER TABLE "payment_orders" ADD COLUMN "decided_by" text;--> statement-breakpoint
CREATE INDEX "payment_orders_hash_idx" ON "payment_orders" USING btree ("receipt_hash");--> statement-breakpoint
CREATE INDEX "payment_orders_tx_idx" ON "payment_orders" USING btree ("receipt_tx");