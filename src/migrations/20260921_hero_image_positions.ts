import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE destinations ADD COLUMN IF NOT EXISTS hero_image_position jsonb;
    ALTER TABLE trips ADD COLUMN IF NOT EXISTS hero_image_position jsonb;
    ALTER TABLE programs ADD COLUMN IF NOT EXISTS hero_image_position jsonb;

    ALTER TABLE destinations_hero_gallery ADD COLUMN IF NOT EXISTS position jsonb;
    ALTER TABLE trips_hero_gallery ADD COLUMN IF NOT EXISTS position jsonb;
    ALTER TABLE programs_hero_gallery ADD COLUMN IF NOT EXISTS position jsonb;
    ALTER TABLE _destinations_v_version_hero_gallery ADD COLUMN IF NOT EXISTS position jsonb;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE destinations DROP COLUMN IF EXISTS hero_image_position;
    ALTER TABLE trips DROP COLUMN IF EXISTS hero_image_position;
    ALTER TABLE programs DROP COLUMN IF EXISTS hero_image_position;

    ALTER TABLE destinations_hero_gallery DROP COLUMN IF EXISTS position;
    ALTER TABLE trips_hero_gallery DROP COLUMN IF EXISTS position;
    ALTER TABLE programs_hero_gallery DROP COLUMN IF EXISTS position;
    ALTER TABLE _destinations_v_version_hero_gallery DROP COLUMN IF EXISTS position;
  `)
}
