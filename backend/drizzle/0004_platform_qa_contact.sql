-- Two scopes for the person who answers a plan question.
--
--   organization_id set   the employer's own designated knowledgeable person,
--                         which SB 553 requires and Verge cannot supply.
--   organization_id null  Spade Security as training provider, the fallback
--                         for personal learners who have no employer plan.
--
-- Idempotent.

ALTER TABLE "qa_contacts" ALTER COLUMN "organization_id" DROP NOT NULL;

-- One primary per employer, and exactly one platform default. Two partial
-- indexes because NULL organization_id would not collide under a plain one.
CREATE UNIQUE INDEX IF NOT EXISTS "qa_contacts_one_primary_per_org"
  ON "qa_contacts" ("organization_id")
  WHERE "is_primary" = true AND "is_active" = true AND "organization_id" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "qa_contacts_one_platform_primary"
  ON "qa_contacts" ((1))
  WHERE "is_primary" = true AND "is_active" = true AND "organization_id" IS NULL;
