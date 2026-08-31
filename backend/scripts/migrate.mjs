/**
 * Applies the SQL migrations in backend/drizzle, in filename order.
 *
 *   node backend/scripts/migrate.mjs                       # show pending
 *   node backend/scripts/migrate.mjs --apply               # apply them
 *   node backend/scripts/migrate.mjs --mark 0000_base.sql  # record, do not run
 *
 * --mark is for adopting a database that already has the schema. The baseline
 * predates this ledger and is not written to be re-runnable, so on an existing
 * database it is recorded rather than executed.
 *
 * Reads DATABASE_URL from the environment first, so it works as a Railway
 * one-off command, and falls back to the uncommented line in backend/.env for
 * local use. Only an uncommented assignment counts — the production URL sits
 * commented directly above the development one, and a careless parse of that
 * file picks the wrong database.
 *
 * Every migration is idempotent on its own, but each is also recorded in
 * _verge_migrations so a re-run is a no-op rather than a re-execution. Each
 * file runs inside its own transaction: a failure leaves that migration
 * unapplied rather than half-applied.
 */
import pg from 'pg';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const drizzleDir = resolve(here, '..', 'drizzle');

const fromEnvFile = () => {
    try {
        const line = readFileSync(resolve(here, '..', '.env'), 'utf8')
            .split(/\r?\n/)
            .find((l) => /^\s*DATABASE_URL\s*=/.test(l));
        return line ? line.replace(/^\s*DATABASE_URL\s*=/, '').trim().replace(/^["']|["']$/g, '') : null;
    } catch {
        return null;
    }
};

const url = process.env.DATABASE_URL || fromEnvFile();
if (!url) { console.error('No DATABASE_URL in the environment or backend/.env'); process.exit(1); }

const database = url.split('/').pop().split('?')[0];
const apply = process.argv.includes('--apply');
const markIndex = process.argv.indexOf('--mark');
const markFile = markIndex > -1 ? process.argv[markIndex + 1] : null;

const files = readdirSync(drizzleDir).filter((f) => f.endsWith('.sql')).sort();

const c = new pg.Client({ connectionString: url });
await c.connect();

await c.query(`
    CREATE TABLE IF NOT EXISTS "_verge_migrations" (
        "name" text PRIMARY KEY,
        "applied_at" timestamp NOT NULL DEFAULT now()
    )
`);

if (markFile) {
    if (!files.includes(markFile)) {
        console.error(`
No such migration: ${markFile}
`);
        await c.end();
        process.exit(1);
    }
    await c.query(
        'insert into "_verge_migrations" (name) values ($1) on conflict (name) do nothing',
        [markFile],
    );
    console.log(`
Recorded ${markFile} as applied against ${database} without running it.
`);
    await c.end();
    process.exit(0);
}

const { rows } = await c.query('select name from "_verge_migrations"');
const done = new Set(rows.map((r) => r.name));
const pending = files.filter((f) => !done.has(f));

console.log(`\nDatabase: ${database}`);
console.log(`Applied:  ${done.size}/${files.length}`);

if (pending.length === 0) {
    console.log('\nNothing pending.\n');
    await c.end();
    process.exit(0);
}

console.log('\nPending:');
pending.forEach((f) => console.log(`  - ${f}`));

if (!apply) {
    console.log('\nDry run. Re-run with --apply to migrate.\n');
    await c.end();
    process.exit(0);
}

console.log('\nApplying:');
let failed = false;
for (const file of pending) {
    const sql = readFileSync(join(drizzleDir, file), 'utf8');
    try {
        await c.query('begin');
        await c.query(sql);
        await c.query('insert into "_verge_migrations" (name) values ($1)', [file]);
        await c.query('commit');
        console.log(`  ok    ${file}`);
    } catch (error) {
        await c.query('rollback');
        console.error(`  FAIL  ${file}: ${error.message}`);
        // Stop rather than continue: later migrations generally assume the
        // earlier ones landed.
        failed = true;
        break;
    }
}

await c.end();
console.log(failed ? '\nStopped on failure. Nothing after the failed file was applied.\n' : '\nDone.\n');
process.exitCode = failed ? 1 : 0;
