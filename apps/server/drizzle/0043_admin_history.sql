CREATE TABLE "admin_generation_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"outcome" text
);
--> statement-breakpoint
CREATE TABLE "admin_action_history" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"time" timestamp with time zone DEFAULT now() NOT NULL,
	"admin_id" uuid NOT NULL,
	"change" jsonb NOT NULL,
	"reason" text
);
--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "created_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "llm_token_usage" ADD COLUMN "generation_id" uuid;--> statement-breakpoint
ALTER TABLE "telemetry_events" ADD COLUMN "result_id" uuid;--> statement-breakpoint
ALTER TABLE "monitoring_incidents" ADD COLUMN "assigned_to_id" uuid;--> statement-breakpoint
ALTER TABLE "monitoring_incidents" ADD COLUMN "ended_by" text;--> statement-breakpoint
ALTER TABLE "monitoring_samples" ADD COLUMN "release" text;--> statement-breakpoint
ALTER TABLE "admin_generation_runs" ADD CONSTRAINT "admin_generation_runs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_generation_time_idx" ON "admin_generation_runs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "admin_action_history_time_idx" ON "admin_action_history" USING btree ("time");--> statement-breakpoint
CREATE INDEX "llm_usage_generation_idx" ON "llm_token_usage" USING btree ("generation_id") WHERE "llm_token_usage"."generation_id" IS NOT NULL;