import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

// Idempotent on purpose: columns may already exist on environments where they
// were added via direct ALTER before this migration was recorded.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "destinations" ADD COLUMN IF NOT EXISTS "min_participants" integer;
    ALTER TABLE "destinations" ADD COLUMN IF NOT EXISTS "cancellation_notice_days" integer;

    ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "min_participants" integer;
    ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "cancellation_notice_days" integer;

    ALTER TABLE "_destinations_v" ADD COLUMN IF NOT EXISTS "version_min_participants" integer;
    ALTER TABLE "_destinations_v" ADD COLUMN IF NOT EXISTS "version_cancellation_notice_days" integer;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "_destinations_v" DROP COLUMN IF EXISTS "version_cancellation_notice_days";
    ALTER TABLE "_destinations_v" DROP COLUMN IF EXISTS "version_min_participants";

    ALTER TABLE "trips" DROP COLUMN IF EXISTS "cancellation_notice_days";
    ALTER TABLE "trips" DROP COLUMN IF EXISTS "min_participants";

    ALTER TABLE "destinations" DROP COLUMN IF EXISTS "cancellation_notice_days";
    ALTER TABLE "destinations" DROP COLUMN IF EXISTS "min_participants";
  `)
}
