import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Opleiding, stage, brevet en evaluatie van scheidsrechters (/beheer/opleiding).
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  CREATE TABLE IF NOT EXISTS "sr_loopbanen" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"official_id" integer NOT NULL,
  	"gestart" timestamp(3) with time zone,
  	"theorie" jsonb,
  	"praktijk" jsonb,
  	"stage_doel" numeric DEFAULT 3,
  	"begeleider_id" integer,
  	"club_id" integer,
  	"brevet_nr" varchar,
  	"brevet_op" timestamp(3) with time zone,
  	"inactief" boolean DEFAULT false,
  	"seizoenen" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  CREATE TABLE IF NOT EXISTS "sr_evaluaties" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"official_id" integer NOT NULL,
  	"match_id" integer,
  	"sleutel" varchar NOT NULL,
  	"wat" varchar,
  	"door_id" integer,
  	"door_naam" varchar,
  	"op" timestamp(3) with time zone NOT NULL,
  	"stage" boolean DEFAULT false,
  	"gunstig" boolean DEFAULT false,
  	"scores" jsonb,
  	"tekst" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  DO $$ BEGIN
    ALTER TABLE "sr_loopbanen" ADD CONSTRAINT "sr_loopbanen_official_id_officials_id_fk" FOREIGN KEY ("official_id") REFERENCES "public"."officials"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "sr_loopbanen" ADD CONSTRAINT "sr_loopbanen_begeleider_id_officials_id_fk" FOREIGN KEY ("begeleider_id") REFERENCES "public"."officials"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "sr_loopbanen" ADD CONSTRAINT "sr_loopbanen_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "sr_evaluaties" ADD CONSTRAINT "sr_evaluaties_official_id_officials_id_fk" FOREIGN KEY ("official_id") REFERENCES "public"."officials"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "sr_evaluaties" ADD CONSTRAINT "sr_evaluaties_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "sr_evaluaties" ADD CONSTRAINT "sr_evaluaties_door_id_users_id_fk" FOREIGN KEY ("door_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  CREATE UNIQUE INDEX IF NOT EXISTS "sr_loopbanen_official_idx" ON "sr_loopbanen" USING btree ("official_id");
  CREATE INDEX IF NOT EXISTS "sr_loopbanen_begeleider_idx" ON "sr_loopbanen" USING btree ("begeleider_id");
  CREATE INDEX IF NOT EXISTS "sr_loopbanen_club_idx" ON "sr_loopbanen" USING btree ("club_id");
  CREATE INDEX IF NOT EXISTS "sr_loopbanen_updated_at_idx" ON "sr_loopbanen" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "sr_loopbanen_created_at_idx" ON "sr_loopbanen" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "sr_evaluaties_official_idx" ON "sr_evaluaties" USING btree ("official_id");
  CREATE INDEX IF NOT EXISTS "sr_evaluaties_match_idx" ON "sr_evaluaties" USING btree ("match_id");
  CREATE UNIQUE INDEX IF NOT EXISTS "sr_evaluaties_sleutel_idx" ON "sr_evaluaties" USING btree ("sleutel");
  CREATE INDEX IF NOT EXISTS "sr_evaluaties_door_idx" ON "sr_evaluaties" USING btree ("door_id");
  CREATE INDEX IF NOT EXISTS "sr_evaluaties_updated_at_idx" ON "sr_evaluaties" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "sr_evaluaties_created_at_idx" ON "sr_evaluaties" USING btree ("created_at");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DROP TABLE IF EXISTS "sr_evaluaties" CASCADE;
  DROP TABLE IF EXISTS "sr_loopbanen" CASCADE;`)
}
