-- Everything added after the baseline, in one reproducible step.
--
-- These objects were previously applied to the development database by hand,
-- because `drizzle-kit push` wanted to truncate organization_members to add an
-- unrelated unique constraint. Written out here so a fresh environment, and
-- production, can reach the same schema without that.
--
-- Every statement is idempotent: safe to run against a database that already
-- has some of this.

-- ---------------------------------------------------------------- enums
DO $$ BEGIN
  CREATE TYPE "entitlement_source" AS ENUM ('PURCHASE', 'GRANT', 'COMP');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "site_type" AS ENUM (
    'OFFICE', 'WAREHOUSE', 'RETAIL', 'CONSTRUCTION', 'HEALTHCARE',
    'EDUCATION', 'FIELD', 'VEHICLE', 'OTHER'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "question_category" AS ENUM (
    'TRAINING_CONTENT', 'WVPP_PROCEDURES', 'REPORTING', 'EMERGENCY_RESPONSE', 'OTHER'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- question_status gains IN_PROGRESS. Adding a value is non-destructive;
-- existing OPEN rows are unaffected and are presented as "New".
DO $$ BEGIN
  ALTER TYPE "question_status" ADD VALUE IF NOT EXISTS 'IN_PROGRESS' AFTER 'OPEN';
EXCEPTION WHEN undefined_object THEN NULL; END $$;

-- ---------------------------------------------------------------- email confirmation
CREATE TABLE IF NOT EXISTS "email_verifications" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "users"("id"),
  "token_hash" text NOT NULL UNIQUE,
  "expires_at" timestamp NOT NULL,
  "used_at" timestamp,
  "created_at" timestamp NOT NULL DEFAULT now()
);

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "email_verified_at" timestamp;

-- ---------------------------------------------------------------- paid access
ALTER TABLE "courses" ADD COLUMN IF NOT EXISTS "price_usd_cents" integer NOT NULL DEFAULT 999;

CREATE TABLE IF NOT EXISTS "entitlements" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "users"("id"),
  "course_id" uuid NOT NULL REFERENCES "courses"("id"),
  "cycle_key" text NOT NULL DEFAULT 'initial',
  "source" "entitlement_source" NOT NULL DEFAULT 'PURCHASE',
  "amount_usd_cents" integer NOT NULL DEFAULT 0,
  "reference" text,
  "granted_by" uuid REFERENCES "users"("id"),
  "granted_at" timestamp NOT NULL DEFAULT now(),
  "expires_at" timestamp,
  "revoked_at" timestamp,
  CONSTRAINT "entitlements_user_course_cycle_unique" UNIQUE ("user_id", "course_id", "cycle_key")
);

-- ---------------------------------------------------------------- sites and hazards
CREATE TABLE IF NOT EXISTS "sites" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL REFERENCES "organizations"("id"),
  "name" text NOT NULL,
  "address" text,
  "site_type" "site_type" NOT NULL DEFAULT 'OTHER',
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "sites_org_idx" ON "sites" ("organization_id");

CREATE TABLE IF NOT EXISTS "site_hazards" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "site_id" uuid NOT NULL REFERENCES "sites"("id"),
  "organization_id" uuid NOT NULL REFERENCES "organizations"("id"),
  "hazard_text" text NOT NULL,
  "corrective_measure" text NOT NULL,
  "type_1_criminal_intent" boolean NOT NULL DEFAULT false,
  "type_2_customer_client" boolean NOT NULL DEFAULT false,
  "type_3_worker_on_worker" boolean NOT NULL DEFAULT false,
  "type_4_personal_relationship" boolean NOT NULL DEFAULT false,
  "identified_at" timestamp NOT NULL DEFAULT now(),
  "corrected_at" timestamp,
  "created_by_user_id" uuid REFERENCES "users"("id"),
  "retired_at" timestamp,
  "created_at" timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "site_hazards_site_idx" ON "site_hazards" ("site_id");
CREATE INDEX IF NOT EXISTS "site_hazards_org_idx" ON "site_hazards" ("organization_id");

CREATE TABLE IF NOT EXISTS "site_hazard_acknowledgements" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "users"("id"),
  "site_id" uuid NOT NULL REFERENCES "sites"("id"),
  "organization_id" uuid NOT NULL REFERENCES "organizations"("id"),
  "hazard_set_hash" text NOT NULL,
  "hazard_count" integer NOT NULL DEFAULT 0,
  "typed_full_name" text NOT NULL,
  "ip_address" text,
  "user_agent" text,
  "acknowledged_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "site_hazard_ack_unique" UNIQUE ("user_id", "site_id", "hazard_set_hash")
);
CREATE INDEX IF NOT EXISTS "site_hazard_ack_org_idx" ON "site_hazard_acknowledgements" ("organization_id");

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "site_id" uuid REFERENCES "sites"("id");

-- ---------------------------------------------------------------- interactive Q&A
ALTER TABLE "interaction_offers" ADD COLUMN IF NOT EXISTS "attested_no_questions" boolean NOT NULL DEFAULT false;
ALTER TABLE "interaction_offers" ADD COLUMN IF NOT EXISTS "contact_shown" text;

CREATE TABLE IF NOT EXISTS "qa_contacts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL REFERENCES "organizations"("id"),
  "user_id" uuid REFERENCES "users"("id"),
  "full_name" text NOT NULL,
  "job_title" text NOT NULL,
  "email" text NOT NULL,
  "phone_number" text,
  "department" text,
  "is_primary" boolean NOT NULL DEFAULT true,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "qa_contacts_org_idx" ON "qa_contacts" ("organization_id");

ALTER TABLE "company_questions" ADD COLUMN IF NOT EXISTS "category" "question_category";
ALTER TABLE "company_questions" ADD COLUMN IF NOT EXISTS "routed_to_contact_id" uuid;
ALTER TABLE "company_questions" ADD COLUMN IF NOT EXISTS "routed_to_name" text;

-- ---------------------------------------------------------------- comprehension bar
-- Verge issues certificates against 80. Existing rows are already at 80; this
-- corrects the default so a quiz created without an explicit mark cannot sit
-- below the standard the certificate asserts.
ALTER TABLE "quizzes" ALTER COLUMN "pass_mark" SET DEFAULT 80;
