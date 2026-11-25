import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

// A single relationship field named `order` inside the `passengers` array collides
// with Payload's hardcoded positional index name `<table>_order_idx`, which makes
// drizzle-kit abort dev push with process.exit(1). Renamed the field to `orderRef`.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "carpool_rides_passengers" RENAME COLUMN "order_id" TO "order_ref_id";
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "carpool_rides_passengers" RENAME COLUMN "order_ref_id" TO "order_id";
  `)
}
