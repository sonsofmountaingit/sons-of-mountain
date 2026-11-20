import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

// Per-departure-date early-bird deadline: each departureDates row can carry its
// own early_bird_until; the doc-level deadline covers the main startDate.
// Backfill copies the doc's deadline into every row so per-date overrides start
// from the same value; clear a row's deadline to fall back to the doc-level one.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE trips_departure_dates ADD COLUMN IF NOT EXISTS early_bird_until timestamptz;
    ALTER TABLE destinations_departure_dates ADD COLUMN IF NOT EXISTS early_bird_until timestamptz;
    ALTER TABLE _destinations_v_version_departure_dates ADD COLUMN IF NOT EXISTS early_bird_until timestamptz;

    UPDATE destinations_departure_dates dd
    SET early_bird_until = d.early_bird_until
    FROM destinations d
    WHERE dd._parent_id = d.id AND d.early_bird_until IS NOT NULL;

    UPDATE trips_departure_dates td
    SET early_bird_until = t.early_bird_until
    FROM trips t
    WHERE td._parent_id = t.id AND t.early_bird_until IS NOT NULL;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE trips_departure_dates DROP COLUMN IF EXISTS early_bird_until;
    ALTER TABLE destinations_departure_dates DROP COLUMN IF EXISTS early_bird_until;
    ALTER TABLE _destinations_v_version_departure_dates DROP COLUMN IF EXISTS early_bird_until;
  `)
}
