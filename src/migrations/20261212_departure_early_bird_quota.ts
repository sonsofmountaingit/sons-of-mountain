import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'
// Per-departure early-bird quota, so a row's remaining count can be verified and
// never given back above its quota. Additive-only and nullable: rows without a
// value keep using the doc-level quota exactly as before.
// IF EXISTS is required: trips have no draft versions table, destinations do.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE IF EXISTS "destinations_departure_dates" ADD COLUMN IF NOT EXISTS "early_bird_spots" numeric;
    ALTER TABLE IF EXISTS "_destinations_v_version_departure_dates" ADD COLUMN IF NOT EXISTS "early_bird_spots" numeric;
    ALTER TABLE IF EXISTS "trips_departure_dates" ADD COLUMN IF NOT EXISTS "early_bird_spots" numeric;
    ALTER TABLE IF EXISTS "_trips_v_version_departure_dates" ADD COLUMN IF NOT EXISTS "early_bird_spots" numeric;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE IF EXISTS "destinations_departure_dates" DROP COLUMN IF EXISTS "early_bird_spots";
    ALTER TABLE IF EXISTS "_destinations_v_version_departure_dates" DROP COLUMN IF EXISTS "early_bird_spots";
    ALTER TABLE IF EXISTS "trips_departure_dates" DROP COLUMN IF EXISTS "early_bird_spots";
    ALTER TABLE IF EXISTS "_trips_v_version_departure_dates" DROP COLUMN IF EXISTS "early_bird_spots";
  `)
}
