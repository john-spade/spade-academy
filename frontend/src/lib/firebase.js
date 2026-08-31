import { initializeApp, getApps } from 'firebase/app';
import { getAuth } from 'firebase/auth';

/**
 * Firebase, used for one job: delivering email.
 *
 * Verge's own database remains the source of truth for who someone is, what
 * they may do, and every training record issued against them. Firebase is
 * here because Google will deliver a verification or password-reset message
 * to any address without a verified sending domain, which unblocks the trial
 * while DNS for the real sending domain is still outstanding.
 *
 * Deliberately not imported: `firebase/analytics`. It loads Google Analytics
 * and sets identifiers in the browser, which is a disclosure and consent
 * question on a product that publishes a privacy policy — not something to
 * switch on as a side effect of wiring up email.
 *
 * These config values are public. A Firebase web API key identifies the
 * project; it does not authorise anything on its own. Access is decided by
 * Firebase security rules and by the backend's service-account key.
 */
const firebaseConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

/** False when the project is not configured, so callers can degrade quietly. */
export const firebaseEnabled = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

// getApps() guards against a second initialisation under Vite's hot reload,
// which throws rather than returning the existing app.
const app = firebaseEnabled
    ? (getApps()[0] ?? initializeApp(firebaseConfig))
    : null;

export const firebaseAuth = app ? getAuth(app) : null;

export default app;
