-- SB 553 plan-specific Q&A.
--
-- Three things this adds, in order of why they matter:
--
--   1. Answers become append-only. A question and its answer are compliance
--      evidence; the previous single `response` column meant a second answer
--      destroyed the first.
--   2. A question records which plan version was in force when it was asked,
--      so the exchange can be read back against the right document.
--   3. Interactivity becomes a per-course policy. SB 553 requires a
--      knowledgeable plan contact; a heat-illness course does not, and
--      applying one rule to the whole catalog misstates both.
--
-- Idempotent: safe to run against a database that already has some of this.

DO $$ BEGIN
  CREATE TYPE "qa_policy" AS ENUM ('NONE', 'OFFER', 'PLAN_CONTACT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ─────────────────────────────────────────────── per-course policy
ALTER TABLE "courses" ADD COLUMN IF NOT EXISTS "qa_policy" "qa_policy" NOT NULL DEFAULT 'OFFER';
-- Verge's own service target, not a statutory deadline. SB 553 sets no
-- response time for plan questions; this drives the overdue flag only.
ALTER TABLE "courses" ADD COLUMN IF NOT EXISTS "qa_response_target_hours" integer NOT NULL DEFAULT 24;
ALTER TABLE "courses" ADD COLUMN IF NOT EXISTS "qa_blocks_completion" boolean NOT NULL DEFAULT true;

-- ──────────────────────────────────── the employer's plan particulars
-- On the version, not the document: a revision can change any of these, and a
-- training record has to point at the set in force when the employee trained.
ALTER TABLE "plan_document_versions" ADD COLUMN IF NOT EXISTS "effective_date" timestamp;
ALTER TABLE "plan_document_versions" ADD COLUMN IF NOT EXISTS "locations_covered" text;
ALTER TABLE "plan_document_versions" ADD COLUMN IF NOT EXISTS "reporting_procedure" text;
ALTER TABLE "plan_document_versions" ADD COLUMN IF NOT EXISTS "emergency_contacts" text;

-- ─────────────────────────────────── evidence carried by a question
ALTER TABLE "company_questions" ADD COLUMN IF NOT EXISTS "plan_document_version_id" uuid;
ALTER TABLE "company_questions" ADD COLUMN IF NOT EXISTS "plan_version_label" text;
-- Stored rather than computed, so changing a course's target later cannot
-- retroactively make past questions overdue.
ALTER TABLE "company_questions" ADD COLUMN IF NOT EXISTS "due_at" timestamp;
ALTER TABLE "company_questions" ADD COLUMN IF NOT EXISTS "first_responded_at" timestamp;

-- ─────────────────────────────────────────── append-only answers
CREATE TABLE IF NOT EXISTS "question_responses" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "question_id" uuid NOT NULL REFERENCES "company_questions"("id"),
  "responder_user_id" uuid REFERENCES "users"("id"),
  -- Captured when answering: an appointment can change, and the record must
  -- still name who actually answered, in what role.
  "responder_name" text NOT NULL,
  "responder_job_title" text,
  "body" text NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "question_responses_question_idx"
  ON "question_responses" ("question_id", "created_at");

-- Carry any answer already recorded into the new history, so nothing that was
-- answered before this migration disappears from the audit trail.
INSERT INTO "question_responses" ("question_id", "responder_user_id", "responder_name", "body", "created_at")
SELECT q."id",
       q."responded_by_user_id",
       COALESCE(u."full_name", q."routed_to_name", 'Unrecorded'),
       q."response",
       COALESCE(q."responded_at", q."asked_at")
FROM "company_questions" q
LEFT JOIN "users" u ON u."id" = q."responded_by_user_id"
WHERE q."response" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "question_responses" r WHERE r."question_id" = q."id");

-- Backfill the first-response timestamp from what is already known.
UPDATE "company_questions"
SET "first_responded_at" = "responded_at"
WHERE "responded_at" IS NOT NULL AND "first_responded_at" IS NULL;

-- SB 553 is the course that carries the plan-contact obligation.
UPDATE "courses" SET "qa_policy" = 'PLAN_CONTACT'
WHERE "requires_plan_acknowledgement" = true AND "qa_policy" = 'OFFER';
