ALTER TABLE "telemetry_events" ADD COLUMN "content_id" uuid;--> statement-breakpoint
ALTER TABLE "telemetry_events" ADD COLUMN "day_id" uuid;--> statement-breakpoint
CREATE INDEX "telemetry_content_idx" ON "telemetry_events" USING btree ("content_id","occurred_at") WHERE "telemetry_events"."content_id" IS NOT NULL;