CREATE TABLE "track_point_revisions" (
	"user_id" uuid NOT NULL,
	"bucket" timestamp with time zone NOT NULL,
	"revision" uuid DEFAULT gen_random_uuid() NOT NULL,
	"point_count" integer NOT NULL,
	CONSTRAINT "track_point_revisions_user_id_bucket_pk" PRIMARY KEY("user_id","bucket")
);
--> statement-breakpoint
ALTER TABLE "track_point_revisions" ADD CONSTRAINT "track_point_revisions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
-- Refresh once per affected bucket and statement, including bulk writes and ON CONFLICT retries.
CREATE FUNCTION refresh_track_point_revisions() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    UPDATE track_point_revisions AS r
    SET point_count = r.point_count - changes.n, revision = gen_random_uuid()
    FROM (
      SELECT user_id, date_bin('15 minutes', ts_utc, 'epoch'::timestamptz) AS bucket, count(*) AS n
      FROM old_points GROUP BY 1, 2
    ) AS changes
    WHERE r.user_id = changes.user_id AND r.bucket = changes.bucket;

    DELETE FROM track_point_revisions AS r
    USING old_points AS p
    WHERE r.user_id = p.user_id AND r.bucket = date_bin('15 minutes', p.ts_utc, 'epoch'::timestamptz)
      AND r.point_count = 0;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    INSERT INTO track_point_revisions (user_id, bucket, point_count)
    SELECT user_id, date_bin('15 minutes', ts_utc, 'epoch'::timestamptz), count(*)
    FROM new_points GROUP BY 1, 2 ORDER BY 1, 2
    ON CONFLICT (user_id, bucket) DO UPDATE
    SET revision = gen_random_uuid(), point_count = track_point_revisions.point_count + excluded.point_count;
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER track_revision_insert AFTER INSERT ON track_points
REFERENCING NEW TABLE AS new_points FOR EACH STATEMENT EXECUTE FUNCTION refresh_track_point_revisions();
--> statement-breakpoint
CREATE TRIGGER track_revision_update AFTER UPDATE ON track_points
REFERENCING OLD TABLE AS old_points NEW TABLE AS new_points FOR EACH STATEMENT EXECUTE FUNCTION refresh_track_point_revisions();
--> statement-breakpoint
CREATE TRIGGER track_revision_delete AFTER DELETE ON track_points
REFERENCING OLD TABLE AS old_points FOR EACH STATEMENT EXECUTE FUNCTION refresh_track_point_revisions();
--> statement-breakpoint
INSERT INTO track_point_revisions (user_id, bucket, point_count)
SELECT user_id, date_bin('15 minutes', ts_utc, 'epoch'::timestamptz), count(*)
FROM track_points GROUP BY 1, 2;
