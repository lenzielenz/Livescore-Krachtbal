import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Infopagina's van de federatie (/info): wat ze aanpaste of zelf toevoegde.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  DO $$ BEGIN
    CREATE TYPE "public"."enum_paginas_icoon" AS ENUM('info', 'fluitje', 'trainer', 'hart', 'jeugd', 'respect', 'euro', 'huis', 'beker', 'boek');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  CREATE TABLE IF NOT EXISTS "paginas" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"slug" varchar NOT NULL,
  	"titel" varchar NOT NULL,
  	"kort" varchar,
  	"icoon" "enum_paginas_icoon" DEFAULT 'info',
  	"tekst" varchar NOT NULL,
  	"zichtbaar" boolean DEFAULT true,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "paginas_id" integer;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_paginas_fk" FOREIGN KEY ("paginas_id") REFERENCES "public"."paginas"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  CREATE UNIQUE INDEX IF NOT EXISTS "paginas_slug_idx" ON "paginas" USING btree ("slug");
  CREATE INDEX IF NOT EXISTS "paginas_updated_at_idx" ON "paginas" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "paginas_created_at_idx" ON "paginas" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_paginas_id_idx" ON "payload_locked_documents_rels" USING btree ("paginas_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_paginas_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_paginas_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "paginas_id";
  DROP TABLE IF EXISTS "paginas" CASCADE;
  DROP TYPE IF EXISTS "public"."enum_paginas_icoon";`)
}
