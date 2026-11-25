import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "trips_departure_dates" (
      "_order" integer NOT NULL,
      "_parent_id" integer NOT NULL,
      "id" varchar PRIMARY KEY NOT NULL,
      "start_date" timestamp with time zone NOT NULL,
      "end_date" timestamp with time zone
    );

    DO $$ BEGIN
      ALTER TABLE "trips_departure_dates"
        ADD CONSTRAINT "trips_departure_dates_parent_id_fk"
        FOREIGN KEY ("_parent_id") REFERENCES "trips"("id") ON DELETE CASCADE;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    CREATE INDEX IF NOT EXISTS "trips_departure_dates_order_idx"
      ON "trips_departure_dates" USING btree ("_order");
    CREATE INDEX IF NOT EXISTS "trips_departure_dates_parent_id_idx"
      ON "trips_departure_dates" USING btree ("_parent_id");

    CREATE TABLE IF NOT EXISTS "destinations_departure_dates" (
      "_order" integer NOT NULL,
      "_parent_id" integer NOT NULL,
      "id" varchar PRIMARY KEY NOT NULL,
      "start_date" timestamp with time zone NOT NULL,
      "end_date" timestamp with time zone
    );

    DO $$ BEGIN
      ALTER TABLE "destinations_departure_dates"
        ADD CONSTRAINT "destinations_departure_dates_parent_id_fk"
        FOREIGN KEY ("_parent_id") REFERENCES "destinations"("id") ON DELETE CASCADE;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    CREATE INDEX IF NOT EXISTS "destinations_departure_dates_order_idx"
      ON "destinations_departure_dates" USING btree ("_order");
    CREATE INDEX IF NOT EXISTS "destinations_departure_dates_parent_id_idx"
      ON "destinations_departure_dates" USING btree ("_parent_id");

    CREATE TABLE IF NOT EXISTS "_destinations_v_version_departure_dates" (
      "_order" integer NOT NULL,
      "_parent_id" integer NOT NULL,
      "id" serial PRIMARY KEY NOT NULL,
      "_uuid" varchar,
      "start_date" timestamp with time zone,
      "end_date" timestamp with time zone
    );

    DO $$ BEGIN
      ALTER TABLE "_destinations_v_version_departure_dates"
        ADD CONSTRAINT "_destinations_v_version_departure_dates_parent_id_fk"
        FOREIGN KEY ("_parent_id") REFERENCES "_destinations_v"("id") ON DELETE CASCADE;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    CREATE INDEX IF NOT EXISTS "_destinations_v_version_departure_dates_order_idx"
      ON "_destinations_v_version_departure_dates" USING btree ("_order");
    CREATE INDEX IF NOT EXISTS "_destinations_v_version_departure_dates_parent_id_idx"
      ON "_destinations_v_version_departure_dates" USING btree ("_parent_id");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP TABLE IF EXISTS "_destinations_v_version_departure_dates";
    DROP TABLE IF EXISTS "destinations_departure_dates";
    DROP TABLE IF EXISTS "trips_departure_dates";
  `)
}