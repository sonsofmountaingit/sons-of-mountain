import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

// Per-departure-date spot allocation: each departureDates row gets its own
// spots_remaining counter; the doc-level counter covers the main startDate.
// Backfill gives every row the doc's full spots_total — the main date keeps the
// doc-level counter that already reflects its bookings. Adjust individual rows
// in the admin if needed.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE trips_departure_dates ADD COLUMN IF NOT EXISTS spots_remaining numeric;
    ALTER TABLE destinations_departure_dates ADD COLUMN IF NOT EXISTS spots_remaining numeric;
    ALTER TABLE _destinations_v_version_departure_dates ADD COLUMN IF NOT EXISTS spots_remaining numeric;

    UPDATE destinations_departure_dates dd
    SET spots_remaining = d.spots_total
    FROM destinations d
    WHERE dd._parent_id = d.id AND d.spots_total IS NOT NULL;

    UPDATE trips_departure_dates td
    SET spots_remaining = t.spots_total
    FROM trips t
    WHERE td._parent_id = t.id AND t.spots_total IS NOT NULL;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE trips_departure_dates DROP COLUMN IF EXISTS spots_remaining;
    ALTER TABLE destinations_departure_dates DROP COLUMN IF EXISTS spots_remaining;
    ALTER TABLE _destinations_v_version_departure_dates DROP COLUMN IF EXISTS spots_remaining;
  `)
}
