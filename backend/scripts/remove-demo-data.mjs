/**
 * Removes seeded demo accounts and organizations from a development database.
 *
 *   node backend/scripts/remove-demo-data.mjs          # show what would go
 *   node backend/scripts/remove-demo-data.mjs --apply  # actually delete
 *
 * Keeps the accounts listed in KEEP_EMAILS and deletes every other user, both
 * demo organizations, and everything that hangs off them — enrollments,
 * certificates, progress, questions, audit entries and support threads.
 *
 * Guarded three ways, because this is not recoverable:
 *   - refuses any database whose name does not end in `_dev`
 *   - does nothing at all without --apply
 *   - runs inside a transaction, so a failure part-way leaves no half-state
 */
import pg from 'pg';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const envPath = resolve(here, '..', '.env');

/** Only an uncommented assignment counts — the production URL sits above it. */
const line = readFileSync(envPath, 'utf8').split(/\r?\n/).find((l) => /^\s*DATABASE_URL\s*=/.test(l));
if (!line) { console.error(`No uncommented DATABASE_URL in ${envPath}`); process.exit(1); }
const url = line.replace(/^\s*DATABASE_URL\s*=/, '').trim().replace(/^["']|["']$/g, '');

const database = url.split('/').pop().split('?')[0];
if (!database.endsWith('_dev')) {
    console.error(`Refusing to run against "${database}" — development databases only.`);
    process.exit(1);
}

const apply = process.argv.includes('--apply');

/** The accounts that survive: the operator login and the owner's own. */
const KEEP_EMAILS = ['admin@vergeacademy.test', 'lracdim@gmail.com'];

const c = new pg.Client({ connectionString: url });
await c.connect();

const { rows: targets } = await c.query(
    'select id, full_name, email from users where email is null or email <> all($1::text[]) order by full_name',
    [KEEP_EMAILS],
);
const { rows: orgs } = await c.query('select id, name from organizations order by name');

if (targets.length === 0 && orgs.length === 0) {
    console.log(`Nothing to remove in ${database}.`);
    await c.end();
    process.exit(0);
}

console.log(`\nDatabase: ${database}\n`);
console.log('Users to remove:');
targets.forEach((u) => console.log(`  - ${u.full_name} <${u.email ?? 'no email'}>`));
console.log('\nOrganizations to remove:');
orgs.forEach((o) => console.log(`  - ${o.name}`));
console.log('\nKeeping:');
KEEP_EMAILS.forEach((e) => console.log(`  - ${e}`));

if (!apply) {
    console.log('\nDry run. Re-run with --apply to delete.\n');
    await c.end();
    process.exit(0);
}

const U = targets.map((u) => u.id);
const O = orgs.map((o) => o.id);

// Children before parents. Every foreign key into users or organizations is
// covered here; miss one and the final delete fails on a constraint.
const steps = [
    ['support_messages', 'thread_id in (select id from support_threads where user_id = any($1) or organization_id = any($2)) or sender_user_id = any($1)'],
    ['support_threads', 'user_id = any($1) or organization_id = any($2) or assigned_to_user_id = any($1)'],
    ['interaction_offers', 'user_id = any($1)'],
    ['company_questions', 'user_id = any($1) or responded_by_user_id = any($1) or organization_id = any($2)'],
    ['plan_acknowledgements', 'user_id = any($1) or organization_id = any($2)'],
    ['plan_document_versions', 'uploaded_by_user_id = any($1) or plan_document_id in (select id from plan_documents where organization_id = any($2))'],
    ['plan_documents', 'organization_id = any($2)'],
    ['site_hazard_acknowledgements', 'user_id = any($1) or organization_id = any($2)'],
    ['site_hazards', 'created_by_user_id = any($1) or organization_id = any($2)'],
    ['sites', 'organization_id = any($2)'],
    ['qa_contacts', 'user_id = any($1) or organization_id = any($2)'],
    ['certificates', 'user_id = any($1)'],
    ['training_records', 'user_id = any($1) or organization_id = any($2)'],
    ['quiz_attempts', 'user_id = any($1)'],
    ['user_lesson_progress', 'user_id = any($1)'],
    ['user_module_progress', 'user_id = any($1)'],
    ['enrollments', 'user_id = any($1)'],
    ['entitlements', 'user_id = any($1) or granted_by = any($1)'],
    ['notifications', 'user_id = any($1)'],
    ['email_verifications', 'user_id = any($1)'],
    ['password_resets', 'user_id = any($1)'],
    ['invites', 'user_id = any($1) or invited_by_user_id = any($1) or organization_id = any($2)'],
    ['organization_course_config', 'updated_by_user_id = any($1) or organization_id = any($2)'],
    ['organization_members', 'user_id = any($1) or invited_by_user_id = any($1) or organization_id = any($2)'],
    ['audit_log', 'actor_user_id = any($1) or organization_id = any($2)'],
];

console.log('\nDeleting:');
try {
    await c.query('begin');

    // A kept account can still point at a doomed organization or site.
    await c.query('update users set organization_id = null, site_id = null where organization_id = any($1::uuid[])', [O]);

    for (const [table, where] of steps) {
        // Bind exactly the parameters a clause names. Postgres rejects both a
        // statement handed more parameters than it uses and one whose type it
        // cannot infer, so unused placeholders are dropped, the remaining one
        // is renumbered, and the arrays are cast explicitly.
        const usesUsers = where.includes('$1');
        const usesOrgs = where.includes('$2');
        const params = [];
        if (usesUsers) params.push(U);
        if (usesOrgs) params.push(O);

        let clause = where;
        if (!usesUsers && usesOrgs) clause = clause.replace(/\$2/g, '$1');
        clause = clause.replace(/any\((\$\d)\)/g, 'any($1::uuid[])');

        const r = await c.query(`delete from "${table}" where ${clause}`, params);
        if (r.rowCount) console.log(`  ${String(r.rowCount).padStart(4)}  ${table}`);
    }

    const du = await c.query('delete from users where id = any($1::uuid[])', [U]);
    const dorg = await c.query('delete from organizations where id = any($1::uuid[])', [O]);
    console.log(`  ${String(du.rowCount).padStart(4)}  users`);
    console.log(`  ${String(dorg.rowCount).padStart(4)}  organizations`);

    await c.query('commit');
    console.log('\nCommitted.\n');
} catch (error) {
    await c.query('rollback');
    console.error('\nRolled back, nothing deleted:', error.message, '\n');
    process.exitCode = 1;
} finally {
    await c.end();
}
