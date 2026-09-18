import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "orders"
      ADD COLUMN IF NOT EXISTS "carpool_details" jsonb;

    ALTER TABLE "carpool_rides"
      ADD COLUMN IF NOT EXISTS "checkout_order_id" integer REFERENCES "orders"("id") ON DELETE SET NULL;

    ALTER TABLE "carpool_rides_passengers"
      ADD COLUMN IF NOT EXISTS "order_id" integer REFERENCES "orders"("id") ON DELETE SET NULL;

    CREATE INDEX IF NOT EXISTS "carpool_rides_checkout_order_idx"
      ON "carpool_rides" ("checkout_order_id");
    CREATE INDEX IF NOT EXISTS "carpool_rides_passengers_order_idx"
      ON "carpool_rides_passengers" ("order_id");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP INDEX IF EXISTS "carpool_rides_passengers_order_idx";
    DROP INDEX IF EXISTS "carpool_rides_checkout_order_idx";
    ALTER TABLE "carpool_rides_passengers" DROP COLUMN IF EXISTS "order_id";
    ALTER TABLE "carpool_rides" DROP COLUMN IF EXISTS "checkout_order_id";
    ALTER TABLE "orders" DROP COLUMN IF EXISTS "carpool_details";
  `)
}
