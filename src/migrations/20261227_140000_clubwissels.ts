import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Van club veranderen (/club/wissels) en tucht: twee nieuwe soorten op het bord van de federatie.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TYPE "public"."enum_dossiers_bron" ADD VALUE IF NOT EXISTS 'clubwissel';
  ALTER TYPE "public"."enum_dossiers_bron" ADD VALUE IF NOT EXISTS 'tucht';
  DO $$ BEGIN
    CREATE TYPE "public"."enum_clubwissels_soort" AS ENUM('juni', 'vrij', 'inactief');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    CREATE TYPE "public"."enum_clubwissels_status" AS ENUM('wacht_club', 'wacht_federatie', 'goedgekeurd', 'uitgevoerd', 'geweigerd', 'ingetrokken');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  CREATE TABLE IF NOT EXISTS "clubwissels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"speler_id" integer NOT NULL,
  	"speler_naam" varchar NOT NULL,
  	"van_club_id" integer,
  	"naar_club_id" integer NOT NULL,
  	"naar_ploeg_id" integer,
  	"soort" "enum_clubwissels_soort" NOT NULL,
  	"status" "enum_clubwissels_status" NOT NULL,
  	"brief" varchar,
  	"ingang" varchar,
  	"door_id" integer,
  	"club_door_id" integer,
  	"club_op" timestamp(3) with time zone,
  	"behandeld_door_id" integer,
  	"behandeld_op" timestamp(3) with time zone,
  	"toelichting" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  DO $$ BEGIN
    ALTER TABLE "clubwissels" ADD CONSTRAINT "clubwissels_speler_id_players_id_fk" FOREIGN KEY ("speler_id") REFERENCES "public"."players"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "clubwissels" ADD CONSTRAINT "clubwissels_van_club_id_clubs_id_fk" FOREIGN KEY ("van_club_id") REFERENCES "public"."clubs"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "clubwissels" ADD CONSTRAINT "clubwissels_naar_club_id_clubs_id_fk" FOREIGN KEY ("naar_club_id") REFERENCES "public"."clubs"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "clubwissels" ADD CONSTRAINT "clubwissels_naar_ploeg_id_teams_id_fk" FOREIGN KEY ("naar_ploeg_id") REFERENCES "public"."teams"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "clubwissels" ADD CONSTRAINT "clubwissels_door_id_users_id_fk" FOREIGN KEY ("door_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "clubwissels" ADD CONSTRAINT "clubwissels_club_door_id_users_id_fk" FOREIGN KEY ("club_door_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "clubwissels" ADD CONSTRAINT "clubwissels_behandeld_door_id_users_id_fk" FOREIGN KEY ("behandeld_door_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  CREATE INDEX IF NOT EXISTS "clubwissels_speler_idx" ON "clubwissels" USING btree ("speler_id");
  CREATE INDEX IF NOT EXISTS "clubwissels_van_club_idx" ON "clubwissels" USING btree ("van_club_id");
  CREATE INDEX IF NOT EXISTS "clubwissels_naar_club_idx" ON "clubwissels" USING btree ("naar_club_id");
  CREATE INDEX IF NOT EXISTS "clubwissels_naar_ploeg_idx" ON "clubwissels" USING btree ("naar_ploeg_id");
  CREATE INDEX IF NOT EXISTS "clubwissels_status_idx" ON "clubwissels" USING btree ("status");
  CREATE INDEX IF NOT EXISTS "clubwissels_door_idx" ON "clubwissels" USING btree ("door_id");
  CREATE INDEX IF NOT EXISTS "clubwissels_club_door_idx" ON "clubwissels" USING btree ("club_door_id");
  CREATE INDEX IF NOT EXISTS "clubwissels_behandeld_door_idx" ON "clubwissels" USING btree ("behandeld_door_id");
  CREATE INDEX IF NOT EXISTS "clubwissels_updated_at_idx" ON "clubwissels" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "clubwissels_created_at_idx" ON "clubwissels" USING btree ("created_at");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DROP TABLE IF EXISTS "clubwissels" CASCADE;
  DROP TYPE IF EXISTS "public"."enum_clubwissels_soort";
  DROP TYPE IF EXISTS "public"."enum_clubwissels_status";`)
}
