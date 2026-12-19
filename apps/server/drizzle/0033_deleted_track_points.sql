CREATE TABLE "deleted_track_points" (
	"user_id" uuid NOT NULL,
	"client_point_id" text NOT NULL,
	CONSTRAINT "deleted_track_points_user_id_client_point_id_pk" PRIMARY KEY("user_id","client_point_id")
);
--> statement-breakpoint
ALTER TABLE "deleted_track_points" ADD CONSTRAINT "deleted_track_points_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;