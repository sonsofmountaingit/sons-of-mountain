import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

// Per-departure-date early-bird allocation: each departureDates row gets its own
// early_bird_spots_remaining counter; the doc-level counter covers the main
// startDate. Backfill gives every row the doc's full early-bird allocation —
// booked early birds (which orders did not date before this change) are treated
// as consumed on the main date. Adjust individual rows in the admin if needed.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE orders_items ADD COLUMN IF NOT EXISTS start_date timestamp with time zone;

    ALTER TABLE trips_departure_dates ADD COLUMN IF NOT EXISTS early_bird_spots_remaining numeric;
    ALTER TABLE destinations_departure_dates ADD COLUMN IF NOT EXISTS early_bird_spots_remaining numeric;
    ALTER TABLE _destinations_v_version_departure_dates ADD COLUMN IF NOT EXISTS early_bird_spots_remaining numeric;

    UPDATE destinations_departure_dates dd
    SET early_bird_spots_remaining = d.early_bird_spots
    FROM destinations d
    WHERE dd._parent_id = d.id AND d.early_bird_spots IS NOT NULL;

    UPDATE trips_departure_dates td
    SET early_bird_spots_remaining = t.early_bird_spots
    FROM trips t
    WHERE td._parent_id = t.id AND t.early_bird_spots IS NOT NULL;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE orders_items DROP COLUMN IF EXISTS start_date;
    ALTER TABLE trips_departure_dates DROP COLUMN IF EXISTS early_bird_spots_remaining;
    ALTER TABLE destinations_departure_dates DROP COLUMN IF EXISTS early_bird_spots_remaining;
    ALTER TABLE _destinations_v_version_departure_dates DROP COLUMN IF EXISTS early_bird_spots_remaining;
  `)
}
