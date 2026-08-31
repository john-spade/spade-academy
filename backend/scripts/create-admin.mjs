/**
 * Creates or re-credentials a Verge platform administrator.
 *
 *   node backend/scripts/create-admin.mjs <email> [password]
 *
 * With no password one is generated and printed. If the email already exists
 * the account is promoted to ADMIN and its password replaced, so this doubles
 * as the way back in when a staff password is lost — there is no other route,
 * because passwords are stored as bcrypt hashes and cannot be read back.
 *
 * Guarded against production. The database name must end in `_dev`, or the
 * script refuses; set ALLOW_NON_DEV=1 to override deliberately. The commented
 * production URL sits directly above the live one in backend/.env, and a
 * careless parse of that file reads the wrong database.
 */
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import pg from 'pg';
import bcrypt from 'bcryptjs';

const here = dirname(fileURLToPath(import.meta.url));
const envPath = resolve(here, '..', '.env');

/** Only an uncommented assignment counts. */
const readDatabaseUrl = () => {
    const line = readFileSync(envPath, 'utf8')
        .split(/\r?\n/)
        .find((l) => /^\s*DATABASE_URL\s*=/.test(l));
    if (!line) throw new Error(`No uncommented DATABASE_URL in ${envPath}`);
    return line.replace(/^\s*DATABASE_URL\s*=/, '').trim().replace(/^["']|["']$/g, '');
};

/** Readable, but with enough entropy to not be worth guessing. */
const generatePassword = () => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    const bytes = randomBytes(20);
    return `Verge-${[...bytes].map((b) => alphabet[b % alphabet.length]).join('')}`;
};

const [, , emailArg, passwordArg] = process.argv;

if (!emailArg) {
    console.error('Usage: node backend/scripts/create-admin.mjs <email> [password]');
    process.exit(1);
}

const email = emailArg.toLowerCase().trim();
const password = passwordArg || generatePassword();
const generated = !passwordArg;

const url = readDatabaseUrl();
const database = url.split('/').pop().split('?')[0];

if (!database.endsWith('_dev') && process.env.ALLOW_NON_DEV !== '1') {
    console.error(`Refusing to run against "${database}" — this script is for development databases.`);
    console.error('If you really mean it, re-run with ALLOW_NON_DEV=1.');
    process.exit(1);
}

const client = new pg.Client({ connectionString: url });
await client.connect();

try {
    const hash = await bcrypt.hash(password, 12);

    // Older databases predate email confirmation. Setting a column that is not
    // there would abort the whole thing, so the statement is built to match.
    const { rows: columns } = await client.query(
        "select column_name from information_schema.columns where table_name = 'users'",
    );
    const has = (name) => columns.some((c) => c.column_name === name);

    const { rows: existing } = await client.query('select id from users where email = $1', [email]);

    if (existing.length > 0) {
        const sets = ['password = $2', "role = 'ADMIN'", 'is_active = true'];
        if (has('must_change_password')) sets.push('must_change_password = false');
        if (has('email_verified_at')) sets.push('email_verified_at = now()');

        await client.query(`update users set ${sets.join(', ')} where id = $1`, [existing[0].id, hash]);
        console.log(`\nUpdated the existing account and promoted it to ADMIN.`);
    } else {
        const cols = ['full_name', 'email', 'password', 'role', 'account_type', 'is_active'];
        const vals = ['Verge Administrator', email, hash, 'ADMIN', 'PERSONAL', true];
        if (has('must_change_password')) { cols.push('must_change_password'); vals.push(false); }
        if (has('email_verified_at')) { cols.push('email_verified_at'); vals.push(new Date()); }

        const placeholders = vals.map((_, i) => `$${i + 1}`).join(', ');
        await client.query(`insert into users (${cols.join(', ')}) values (${placeholders})`, vals);
        console.log(`\nCreated a new platform administrator.`);
    }

    console.log(`  database  ${database}`);
    console.log(`  email     ${email}`);
    console.log(`  password  ${password}`);
    if (generated) console.log('\nThis password was generated and is shown once. Store it now.');
    console.log('');
} finally {
    await client.end();
}
