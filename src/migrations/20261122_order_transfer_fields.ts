import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

// Admin "order item transfer": adds the sidebar transfer target (polymorphic
// relationship to trips/programs/destinations, stored as jsonb) and the
// read-only transfer note to orders. Additive-only; safe for the live database.
// The payload_locked_documents_rels columns let Payload's admin lock system
// resolve the polymorphic relation when a document is locked for editing.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "orders"
      ADD COLUMN IF NOT EXISTS "transfer_item_to" jsonb,
      ADD COLUMN IF NOT EXISTS "transfer_note" varchar;

    -- The polymorphic relationship field needs the orders_rels side table.
    CREATE TABLE IF NOT EXISTS "orders_rels" (
      "id" serial PRIMARY KEY,
      "order" integer,
      "parent_id" integer NOT NULL REFERENCES "orders"("id") ON DELETE CASCADE,
      "path" varchar NOT NULL,
      "trips_id" integer,
      "programs_id" integer,
      "destinations_id" integer
    );
    DO $$ BEGIN
      ALTER TABLE "orders_rels" ADD CONSTRAINT "orders_rels_trips_fk" FOREIGN KEY ("trips_id") REFERENCES "trips"("id") ON DELETE SET NULL;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN
      ALTER TABLE "orders_rels" ADD CONSTRAINT "orders_rels_programs_fk" FOREIGN KEY ("programs_id") REFERENCES "programs"("id") ON DELETE SET NULL;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN
      ALTER TABLE "orders_rels" ADD CONSTRAINT "orders_rels_destinations_fk" FOREIGN KEY ("destinations_id") REFERENCES "destinations"("id") ON DELETE SET NULL;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    CREATE INDEX IF NOT EXISTS "orders_rels_parent_id_idx" ON "orders_rels" ("parent_id");
    CREATE INDEX IF NOT EXISTS "orders_rels_trips_id_idx" ON "orders_rels" ("trips_id");
    CREATE INDEX IF NOT EXISTS "orders_rels_programs_id_idx" ON "orders_rels" ("programs_id");
    CREATE INDEX IF NOT EXISTS "orders_rels_destinations_id_idx" ON "orders_rels" ("destinations_id");

    ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "trips_id" integer;
    ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "programs_id" integer;
    ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "destinations_id" integer;

    DO $$ BEGIN
      ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_trips_fk" FOREIGN KEY ("trips_id") REFERENCES "trips"("id") ON DELETE CASCADE;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN
      ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_programs_fk" FOREIGN KEY ("programs_id") REFERENCES "programs"("id") ON DELETE CASCADE;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN
      ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_destinations_fk" FOREIGN KEY ("destinations_id") REFERENCES "destinations"("id") ON DELETE CASCADE;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_trips_id_idx" ON "payload_locked_documents_rels" USING btree ("trips_id");
    CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_programs_id_idx" ON "payload_locked_documents_rels" USING btree ("programs_id");
    CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_destinations_id_idx" ON "payload_locked_documents_rels" USING btree ("destinations_id");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "orders"
      DROP COLUMN IF EXISTS "transfer_item_to",
      DROP COLUMN IF EXISTS "transfer_note";
    -- The payload_locked_documents_rels columns are shared with other
    -- collections' polymorphic relations and are intentionally left in place.
  `)
}
