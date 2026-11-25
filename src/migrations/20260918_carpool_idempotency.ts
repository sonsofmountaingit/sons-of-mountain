import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS "carpool_rides_checkout_order_unique_idx"
      ON "carpool_rides" ("checkout_order_id")
      WHERE "checkout_order_id" IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS "carpool_rides_passengers_order_unique_idx"
      ON "carpool_rides_passengers" ("order_id")
      WHERE "order_id" IS NOT NULL;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP INDEX IF EXISTS "carpool_rides_passengers_order_unique_idx";
    DROP INDEX IF EXISTS "carpool_rides_checkout_order_unique_idx";
  `)
}
