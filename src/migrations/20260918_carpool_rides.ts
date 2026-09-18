import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE "enum_carpool_rides_status" AS ENUM ('open', 'full', 'closed');
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$;
    DO $$ BEGIN
      CREATE TYPE "enum_carpool_rides_source" AS ENUM ('admin', 'registration');
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$;

    CREATE TABLE IF NOT EXISTS "carpool_rides" (
      "id" serial PRIMARY KEY,
      "status" "enum_carpool_rides_status" DEFAULT 'open' NOT NULL,
      "source" "enum_carpool_rides_source" DEFAULT 'admin' NOT NULL,
      "vehicle_type" varchar NOT NULL,
      "seats_available" numeric NOT NULL,
      "departure_from" varchar NOT NULL,
      "departure_time" timestamp(3) with time zone,
      "notes" text,
      "destination_id" integer REFERENCES "destinations"("id") ON DELETE SET NULL,
      "trip_id" integer REFERENCES "trips"("id") ON DELETE SET NULL,
      "program_id" integer REFERENCES "programs"("id") ON DELETE SET NULL,
      "organizer_registration_id" integer REFERENCES "registrations"("id") ON DELETE SET NULL,
      "organizer_name" varchar,
      "organizer_email" varchar,
      "organizer_phone" varchar,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );

    CREATE INDEX IF NOT EXISTS "carpool_rides_status_idx" ON "carpool_rides" ("status");
    CREATE INDEX IF NOT EXISTS "carpool_rides_destination_idx" ON "carpool_rides" ("destination_id");
    CREATE INDEX IF NOT EXISTS "carpool_rides_trip_idx" ON "carpool_rides" ("trip_id");
    CREATE INDEX IF NOT EXISTS "carpool_rides_program_idx" ON "carpool_rides" ("program_id");
    CREATE INDEX IF NOT EXISTS "carpool_rides_organizer_registration_idx" ON "carpool_rides" ("organizer_registration_id");

    CREATE TABLE IF NOT EXISTS "carpool_rides_passengers" (
      "_order" integer NOT NULL,
      "_parent_id" integer NOT NULL REFERENCES "carpool_rides"("id") ON DELETE CASCADE,
      "id" varchar PRIMARY KEY,
      "registration_id" integer REFERENCES "registrations"("id") ON DELETE SET NULL,
      "name" varchar,
      "email" varchar,
      "phone" varchar
    );
    CREATE INDEX IF NOT EXISTS "carpool_rides_passengers_order_idx" ON "carpool_rides_passengers" ("_order");
    CREATE INDEX IF NOT EXISTS "carpool_rides_passengers_parent_id_idx" ON "carpool_rides_passengers" ("_parent_id");
    CREATE INDEX IF NOT EXISTS "carpool_rides_passengers_registration_idx" ON "carpool_rides_passengers" ("registration_id");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP TABLE IF EXISTS "carpool_rides_passengers";
    DROP TABLE IF EXISTS "carpool_rides";
    DROP TYPE IF EXISTS "enum_carpool_rides_source";
    DROP TYPE IF EXISTS "enum_carpool_rides_status";
  `)
}
