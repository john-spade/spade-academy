// One-off DDL to add the Personal/Corporate onboarding schema.
// Equivalent to what `drizzle-kit push` would produce, applied without
// interactive prompts. Run: node scripts/push-auth-schema.mjs
import 'dotenv/config';
import pkg from 'pg';
const { Client } = pkg;

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}

const ssl = process.env.NODE_ENV === 'production'
  ? { rejectUnauthorized: false }
  : false;

const enumDefs = [
  ["account_type", "('PERSONAL', 'CORPORATE')"],
  ["member_role", "('OWNER', 'ADMIN', 'MANAGER', 'KNOWLEDGEABLE_CONTACT', 'LEARNER')"],
  ["org_status", "('REQUESTED', 'ACTIVE', 'SUSPENDED')"],
  ["membership_status", "('INVITED', 'ACTIVE', 'REMOVED')"],
  ["enrollment_source", "('PERSONAL', 'CORPORATE')"],
  ["enrollment_status", "('ACTIVE', 'COMPLETED', 'WITHDRAWN')"],
];
const enumStatements = enumDefs.map(
  ([name, values]) => `DO $$ BEGIN
     IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = '${name}') THEN
       CREATE TYPE ${name} AS ENUM ${values};
     END IF;
   END $$`
);

const statements = [
  ...enumStatements,

  // users: relax employee_id, add onboarding columns
  `ALTER TABLE users ALTER COLUMN employee_id DROP NOT NULL`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_number text`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS account_type account_type NOT NULL DEFAULT 'PERSONAL'`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS organization_id uuid`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS member_role member_role`,

  // organizations
  `CREATE TABLE IF NOT EXISTS organizations (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     name text NOT NULL,
     admin_name text NOT NULL,
     work_email text UNIQUE,
     job_title text,
     employee_count integer NOT NULL DEFAULT 0,
     ca_locations jsonb NOT NULL DEFAULT '[]',
     training_need text,
     plan_version text,
     renewal_months integer NOT NULL DEFAULT 12,
     status org_status NOT NULL DEFAULT 'REQUESTED',
     billing_email text,
     created_at timestamp NOT NULL DEFAULT now(),
     updated_at timestamp NOT NULL DEFAULT now()
   )`,

  // organization_members
  `CREATE TABLE IF NOT EXISTS organization_members (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     organization_id uuid NOT NULL REFERENCES organizations(id),
     user_id uuid NOT NULL REFERENCES users(id),
     member_role member_role NOT NULL,
     status membership_status NOT NULL DEFAULT 'INVITED',
     invited_by_user_id uuid REFERENCES users(id),
     invited_at timestamp NOT NULL DEFAULT now(),
     joined_at timestamp,
     UNIQUE (organization_id, user_id)
   )`,

  // FK from users -> organizations
  `DO $$ BEGIN
     IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_organization_id_fk') THEN
       ALTER TABLE users ADD CONSTRAINT users_organization_id_fk
         FOREIGN KEY (organization_id) REFERENCES organizations(id);
     END IF;
   END $$`,

  // enrollments
  `CREATE TABLE IF NOT EXISTS enrollments (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     user_id uuid NOT NULL REFERENCES users(id),
     course_id uuid NOT NULL REFERENCES courses(id),
     source enrollment_source NOT NULL DEFAULT 'PERSONAL',
     status enrollment_status NOT NULL DEFAULT 'ACTIVE',
     enrolled_at timestamp NOT NULL DEFAULT now(),
     completed_at timestamp,
     UNIQUE (user_id, course_id)
   )`,
];

const client = new Client({ connectionString: url, ssl });
try {
  await client.connect();
  for (const sql of statements) {
    await client.query(sql);
    console.log('OK:', sql.split('\n')[0].slice(0, 70));
  }
  console.log('Auth schema applied successfully.');
} catch (err) {
  console.error('Failed:', err.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
