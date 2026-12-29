CREATE TABLE "admin_issues" (
	"key" text PRIMARY KEY NOT NULL,
	"state" text NOT NULL,
	"last_event_id" bigint NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid
);
--> statement-breakpoint
CREATE TABLE "ai_attempts" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"model" text NOT NULL,
	"kind" text NOT NULL,
	"duration_ms" integer NOT NULL,
	"error_code" text
);
--> statement-breakpoint
CREATE TABLE "monitoring_incidents" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"metric" text NOT NULL,
	"detail" text,
	"threshold" double precision NOT NULL,
	"value" double precision NOT NULL,
	"peak" double precision NOT NULL,
	"opened_at" timestamp with time zone NOT NULL,
	"last_seen" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone,
	"closed_by" text,
	"closed_by_id" uuid,
	"recovered_at" timestamp with time zone,
	"delivery" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "monitoring_rules" (
	"metric" text PRIMARY KEY NOT NULL,
	"enabled" boolean NOT NULL,
	"threshold" double precision NOT NULL,
	"telegram" boolean NOT NULL,
	"revision" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid NOT NULL,
	"last_attempt" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "monitoring_samples" (
	"sampled_at" timestamp with time zone PRIMARY KEY NOT NULL,
	"uptime_seconds" integer NOT NULL,
	"cpu_percent" double precision,
	"rss_bytes" bigint NOT NULL,
	"heap_bytes" bigint NOT NULL,
	"lag_ms" double precision,
	"free_bytes" bigint,
	"total_bytes" bigint,
	"received_bps" double precision,
	"sent_bps" double precision,
	"connections" integer NOT NULL,
	"active_connections" integer NOT NULL,
	"max_connections" integer NOT NULL,
	"pool_total" integer NOT NULL,
	"pool_waiting" integer NOT NULL,
	"pool_max" integer NOT NULL,
	"database_bytes" bigint NOT NULL,
	"storage_bytes" bigint NOT NULL,
	"requests" integer,
	"rps" double precision,
	"p95_ms" integer,
	"p99_ms" integer,
	"error_percent" double precision,
	"dropped_delta" integer,
	"dropped" bigint,
	"new_error_visitors" integer,
	"daily_usd" double precision NOT NULL
);
--> statement-breakpoint
CREATE TABLE "monitoring_slow_operations" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"sampled_at" timestamp with time zone NOT NULL,
	"table_name" text NOT NULL,
	"operation" text NOT NULL,
	"calls" integer NOT NULL,
	"max_ms" double precision NOT NULL
);
--> statement-breakpoint
ALTER TABLE "telemetry_events" ADD COLUMN "occurred_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
UPDATE "telemetry_events" SET "occurred_at" = "created_at";--> statement-breakpoint
ALTER TABLE "telemetry_events" ADD COLUMN "client_event_id" uuid;--> statement-breakpoint
ALTER TABLE "telemetry_events" ADD COLUMN "linked_user_id" uuid;--> statement-breakpoint
ALTER TABLE "telemetry_events" ADD COLUMN "device_id" uuid;--> statement-breakpoint
ALTER TABLE "telemetry_events" ADD COLUMN "release" text;--> statement-breakpoint
ALTER TABLE "telemetry_events" ADD COLUMN "os" text;--> statement-breakpoint
ALTER TABLE "telemetry_events" ADD COLUMN "browser" text;--> statement-breakpoint
ALTER TABLE "telemetry_events" ADD COLUMN "stack" text;--> statement-breakpoint
ALTER TABLE "telemetry_events" ADD COLUMN "queue_size" integer;--> statement-breakpoint
ALTER TABLE "telemetry_events" ADD COLUMN "db_version" integer;--> statement-breakpoint
ALTER TABLE "telemetry_events" ADD COLUMN "cls" double precision;--> statement-breakpoint
ALTER TABLE "telemetry_events" ADD COLUMN "last_sync_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "creation_source" text;--> statement-breakpoint
ALTER TABLE "admin_issues" ADD CONSTRAINT "admin_issues_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monitoring_slow_operations" ADD CONSTRAINT "monitoring_slow_operations_sampled_at_monitoring_samples_sampled_at_fk" FOREIGN KEY ("sampled_at") REFERENCES "public"."monitoring_samples"("sampled_at") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_attempts_time_idx" ON "ai_attempts" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "monitoring_current_idx" ON "monitoring_incidents" USING btree ("metric") WHERE "monitoring_incidents"."recovered_at" is null;--> statement-breakpoint
CREATE INDEX "monitoring_opened_idx" ON "monitoring_incidents" USING btree ("opened_at");--> statement-breakpoint
CREATE INDEX "monitoring_closed_idx" ON "monitoring_incidents" USING btree ("closed_at");--> statement-breakpoint
CREATE INDEX "monitoring_slow_time_idx" ON "monitoring_slow_operations" USING btree ("sampled_at");--> statement-breakpoint
ALTER TABLE "telemetry_events" ADD CONSTRAINT "telemetry_events_linked_user_id_users_id_fk" FOREIGN KEY ("linked_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "llm_usage_time_idx" ON "llm_token_usage" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "telemetry_client_event_idx" ON "telemetry_events" USING btree ("client_event_id") WHERE "telemetry_events"."client_event_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "telemetry_session_idx" ON "telemetry_events" USING btree ("session_id","occurred_at","id") WHERE "telemetry_events"."session_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "telemetry_linked_user_idx" ON "telemetry_events" USING btree ("linked_user_id") WHERE "telemetry_events"."linked_user_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "telemetry_occurred_idx" ON "telemetry_events" USING btree ("occurred_at","id");