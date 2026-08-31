-- Product support conversations between a customer and Verge staff.
--
-- Separate from company_questions by design: that table carries the SB 553
-- interactive Q&A, which is evidence in a compliance record. Helpdesk
-- traffic does not belong in it.
--
-- Idempotent: safe to run against a database that already has some of this.

DO $$ BEGIN
  CREATE TYPE "support_thread_status" AS ENUM ('OPEN', 'PENDING', 'RESOLVED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "support_threads" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "users"("id"),
  "organization_id" uuid REFERENCES "organizations"("id"),
  "subject" text NOT NULL,
  "status" "support_thread_status" NOT NULL DEFAULT 'OPEN',
  "assigned_to_user_id" uuid REFERENCES "users"("id"),
  "last_message_at" timestamp NOT NULL DEFAULT now(),
  "last_staff_read_at" timestamp,
  "last_user_read_at" timestamp,
  "created_at" timestamp NOT NULL DEFAULT now()
);

-- The inbox is ordered by activity and filtered by status; the learner's own
-- list is by user. Both are covered here.
CREATE INDEX IF NOT EXISTS "support_threads_activity_idx"
  ON "support_threads" ("status", "last_message_at" DESC);
CREATE INDEX IF NOT EXISTS "support_threads_user_idx"
  ON "support_threads" ("user_id", "last_message_at" DESC);

CREATE TABLE IF NOT EXISTS "support_messages" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "thread_id" uuid NOT NULL REFERENCES "support_threads"("id"),
  "sender_user_id" uuid NOT NULL REFERENCES "users"("id"),
  "from_staff" boolean NOT NULL DEFAULT false,
  "body" text NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "support_messages_thread_idx"
  ON "support_messages" ("thread_id", "created_at");
