import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE _destinations_v
      ADD COLUMN IF NOT EXISTS version_hero_image_position jsonb;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE _destinations_v
      DROP COLUMN IF EXISTS version_hero_image_position;
  `)
}
