import { readFileSync } from 'node:fs';
import { initializeApp, cert, getApps, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { FIREBASE_SERVICE_ACCOUNT_PATH, FIREBASE_SERVICE_ACCOUNT_JSON } from '../config.js';

/**
 * Firebase Admin, used for one job during the trial: getting verification
 * mail delivered.
 *
 * Google will deliver to any address without a verified sending domain,
 * which is what Resend cannot do until DNS is in place. Verge's own database
 * stays the source of truth — Firebase holds a shadow record whose only
 * meaningful field is whether the address has been confirmed.
 *
 * Every function here degrades to null or false when the project is not
 * configured, so the existing SMTP path keeps working untouched.
 */

let app: App | null = null;
let auth: Auth | null = null;

/**
 * The service-account credential, from wherever this environment keeps it.
 *
 * Inline JSON wins: a deployed host has no filesystem to drop a key file on,
 * so the path form is a development convenience rather than the primary way
 * in. Newlines inside the private key survive either route — a value pasted
 * into a dashboard often arrives with them escaped.
 */
const loadCredential = (): Record<string, any> | null => {
    if (FIREBASE_SERVICE_ACCOUNT_JSON) {
        const parsed = JSON.parse(FIREBASE_SERVICE_ACCOUNT_JSON);
        if (typeof parsed.private_key === 'string') {
            parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
        }
        return parsed;
    }
    if (FIREBASE_SERVICE_ACCOUNT_PATH) {
        return JSON.parse(readFileSync(FIREBASE_SERVICE_ACCOUNT_PATH, 'utf8'));
    }
    return null;
};

try {
    const credentials = loadCredential();
    if (credentials) {
        app = getApps()[0] ?? initializeApp({ credential: cert(credentials as any) }, 'verge-mail');
        auth = getAuth(app);
        console.log(`[firebase] admin ready for project ${credentials.project_id}`);
    }
} catch (error) {
    // A missing or malformed key must not take the API down: mail simply
    // falls back to SMTP, which is where it was before Firebase existed.
    console.warn('[firebase] disabled:', error instanceof Error ? error.message : error);
}

export const firebaseEnabled = () => auth !== null;

/**
 * The Firebase record mirroring one Verge user.
 *
 * Keyed by the Verge user id so the two never drift apart, and so a lookup
 * needs no extra column. Created on demand — most accounts never need one,
 * because employee-ID logins have no address to verify.
 */
export const ensureFirebaseUser = async (userId: string, email: string, displayName?: string) => {
    if (!auth) return null;

    try {
        const existing = await auth.getUser(userId);
        // Someone can change their address in Verge; the shadow record has to
        // follow, or the confirmation goes to the address they just left.
        if (existing.email !== email) {
            return await auth.updateUser(userId, { email, emailVerified: false });
        }
        return existing;
    } catch (error: any) {
        // firebase-admin puts the code at the top level; errorInfo is a
        // secondary copy that is not always populated.
        const code = error?.code ?? error?.errorInfo?.code;
        if (code !== 'auth/user-not-found') throw error;
        return await auth.createUser({ uid: userId, email, displayName, emailVerified: false });
    }
};

/**
 * A one-time token letting the browser act as this user in Firebase.
 *
 * Needed because only the client SDK asks Google to *send* the message; the
 * Admin SDK can generate a verification link but will not deliver it, which
 * would put us back to needing our own SMTP.
 */
export const mintCustomToken = async (userId: string) => {
    if (!auth) return null;
    return auth.createCustomToken(userId);
};

/** Whether Google has seen this address confirmed. */
export const isEmailVerifiedInFirebase = async (userId: string) => {
    if (!auth) return false;
    try {
        const user = await auth.getUser(userId);
        return user.emailVerified === true;
    } catch {
        return false;
    }
};
