CREATE TABLE "destination_review_trips" (
	"review_id" uuid NOT NULL,
	"trip_id" uuid NOT NULL,
	"dates" date[] DEFAULT '{}' NOT NULL,
	CONSTRAINT "destination_review_trips_review_id_trip_id_pk" PRIMARY KEY("review_id","trip_id")
);
--> statement-breakpoint
ALTER TABLE "destination_review_trips" ADD CONSTRAINT "destination_review_trips_review_id_destination_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."destination_reviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "destination_review_trips" ADD CONSTRAINT "destination_review_trips_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "destination_review_trips_trip_idx" ON "destination_review_trips" USING btree ("trip_id");