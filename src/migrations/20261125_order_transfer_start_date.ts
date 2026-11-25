import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

// Admin "order item transfer": adds the chosen start date (ISO date string)
// for the sidebar transfer dropdown to orders. Additive-only; safe for the
// live database.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "transfer_item_to_start_date" varchar;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "orders" DROP COLUMN IF EXISTS "transfer_item_to_start_date";
  `)
}
