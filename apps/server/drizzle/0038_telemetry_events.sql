-- 0035–0037 were applied without snapshots. Keep only the new telemetry DDL.
CREATE TABLE "telemetry_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid,
	"guest_id" uuid,
	"session_id" uuid,
	"source" text NOT NULL,
	"operation" text NOT NULL,
	"screen" text,
	"platform" text,
	"duration_ms" integer,
	"status" integer,
	"code" text,
	"failed" boolean NOT NULL,
	"bytes" bigint,
	CONSTRAINT "telemetry_one_actor" CHECK ("telemetry_events"."user_id" IS NULL OR "telemetry_events"."guest_id" IS NULL)
);--> statement-breakpoint
ALTER TABLE "telemetry_events" ADD CONSTRAINT "telemetry_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "telemetry_time_idx" ON "telemetry_events" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "telemetry_user_idx" ON "telemetry_events" USING btree ("user_id","created_at","id") WHERE "telemetry_events"."user_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "telemetry_guest_idx" ON "telemetry_events" USING btree ("guest_id","created_at","id") WHERE "telemetry_events"."guest_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "telemetry_failure_idx" ON "telemetry_events" USING btree ("created_at","id") WHERE "telemetry_events"."failed";
