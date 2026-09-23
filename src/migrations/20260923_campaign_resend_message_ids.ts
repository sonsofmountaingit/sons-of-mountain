import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "campaigns_resend_message_ids" (
      "_order" integer NOT NULL,
      "_parent_id" integer NOT NULL,
      "id" varchar PRIMARY KEY NOT NULL
    );

    DO $$ BEGIN
      ALTER TABLE "campaigns_resend_message_ids"
        ADD CONSTRAINT "campaigns_resend_message_ids_parent_id_fk"
        FOREIGN KEY ("_parent_id") REFERENCES "campaigns"("id") ON DELETE CASCADE;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    CREATE INDEX IF NOT EXISTS "campaigns_resend_message_ids_order_idx"
      ON "campaigns_resend_message_ids" USING btree ("_order");
    CREATE INDEX IF NOT EXISTS "campaigns_resend_message_ids_parent_id_idx"
      ON "campaigns_resend_message_ids" USING btree ("_parent_id");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP TABLE IF EXISTS "campaigns_resend_message_ids";
  `)
}
