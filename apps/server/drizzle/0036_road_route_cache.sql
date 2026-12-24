CREATE TABLE "road_route_cache" (
  "trip_id" uuid NOT NULL REFERENCES "trips"("id") ON DELETE CASCADE,
  "key" text NOT NULL,
  "geometry" text NOT NULL,
  "distance" integer NOT NULL,
  "duration" integer NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  PRIMARY KEY ("trip_id", "key")
);
--> statement-breakpoint
CREATE INDEX "road_route_cache_expiry" ON "road_route_cache" ("expires_at");
