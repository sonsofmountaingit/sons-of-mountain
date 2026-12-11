import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'
// Registrations carry the departure the customer picked, so confirmation emails
// for items with several dates show the booked one. Additive-only.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "registrations" ADD COLUMN IF NOT EXISTS "start_date" timestamp with time zone;
  `)
}
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "registrations" DROP COLUMN IF EXISTS "start_date";
  `)
}
