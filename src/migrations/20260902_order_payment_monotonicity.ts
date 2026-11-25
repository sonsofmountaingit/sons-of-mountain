import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE OR REPLACE FUNCTION "protect_order_payment_state"()
    RETURNS trigger
    LANGUAGE plpgsql
    AS $$
    BEGIN
      -- A stale checkout/admin write must never downgrade a confirmed order.
      -- Intentional cancellation/refund transitions remain allowed.
      IF OLD."status" = 'paid' AND NEW."status" NOT IN ('paid', 'cancelled', 'refunded') THEN
        NEW."status" := OLD."status";
      END IF;

      IF OLD."payment_status" IN ('partially_paid', 'paid', 'no_payment_required')
        AND NEW."payment_status" IN ('pending', 'failed') THEN
        NEW."payment_status" := OLD."payment_status";
      END IF;

      RETURN NEW;
    END;
    $$;

    DROP TRIGGER IF EXISTS "orders_protect_payment_state" ON "orders";
    CREATE TRIGGER "orders_protect_payment_state"
      BEFORE UPDATE ON "orders"
      FOR EACH ROW
      EXECUTE FUNCTION "protect_order_payment_state"();
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP TRIGGER IF EXISTS "orders_protect_payment_state" ON "orders";
    DROP FUNCTION IF EXISTS "protect_order_payment_state"();
  `)
}
