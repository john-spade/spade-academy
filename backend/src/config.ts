import dotenv from 'dotenv';
dotenv.config();

export const NODE_ENV = process.env.NODE_ENV || 'development';
const isProduction = NODE_ENV === 'production';

/**
 * A secret that must never silently fall back to a shared default. In
 * production a missing value aborts boot; in development we generate a random
 * per-process value so local work still runs but tokens never validate across
 * restarts (which is the correct signal that the variable is unset).
 */
const requireSecret = (name: string, value: string | undefined): string => {
    if (value && value.length >= 32) return value;

    if (isProduction) {
        throw new Error(
            `${name} is missing or shorter than 32 characters. Refusing to start: ` +
            'a weak or default signing secret lets anyone mint an admin token.'
        );
    }

    if (value) {
        console.warn(`[config] ${name} is shorter than 32 characters. Use a longer value before deploying.`);
        return value;
    }

    console.warn(`[config] ${name} is not set. Using an ephemeral development secret; sessions reset on restart.`);
    return `dev-only-${name}-${Math.random().toString(36).slice(2)}${Date.now()}`;
};

export const JWT_SECRET = requireSecret('JWT_SECRET', process.env.JWT_SECRET);
export const JWT_REFRESH_SECRET = requireSecret('JWT_REFRESH_SECRET', process.env.JWT_REFRESH_SECRET);

export const PORT = process.env.PORT || 5000;
export const DATABASE_URL = process.env.DATABASE_URL;
export const REDIS_URL = process.env.REDIS_URL;

export const STORAGE_ENDPOINT = process.env.STORAGE_ENDPOINT;
export const STORAGE_REGION = process.env.STORAGE_REGION || 'auto';
export const STORAGE_BUCKET = process.env.STORAGE_BUCKET;
export const STORAGE_ACCESS_KEY_ID = process.env.STORAGE_ACCESS_KEY_ID;
export const STORAGE_SECRET_ACCESS_KEY = process.env.STORAGE_SECRET_ACCESS_KEY;
export const STORAGE_PUBLIC_URL = process.env.STORAGE_PUBLIC_URL;

export const FRONTEND_URL = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');
export const MARKETING_URL = (process.env.MARKETING_URL || 'http://localhost:8080').replace(/\/$/, '');

// Mail delivery. When unset, the mailer logs to the console instead of sending,
// so invites and resets still produce a usable link in development.
export const SMTP_URL = process.env.SMTP_URL;
export const MAIL_FROM = process.env.MAIL_FROM || 'Verge Academy <academy@spadesecurityservices.com>';
export const FIREBASE_SERVICE_ACCOUNT_PATH = process.env.FIREBASE_SERVICE_ACCOUNT_PATH;
// The whole service-account JSON, for hosts with no filesystem to put a key
// file on. Preferred over the path when both are set.
export const FIREBASE_SERVICE_ACCOUNT_JSON = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;

// Token lifetimes.
export const ACCESS_TOKEN_TTL = process.env.ACCESS_TOKEN_TTL || '2h';
export const REFRESH_TOKEN_TTL = process.env.REFRESH_TOKEN_TTL || '30d';
export const INVITE_TTL_DAYS = Number(process.env.INVITE_TTL_DAYS || 14);
export const PASSWORD_RESET_TTL_MINUTES = Number(process.env.PASSWORD_RESET_TTL_MINUTES || 60);
export const EMAIL_VERIFY_TTL_HOURS = Number(process.env.EMAIL_VERIFY_TTL_HOURS || 48);

// Upload limits. Videos are large; everything else is not.
export const MAX_VIDEO_BYTES = Number(process.env.MAX_VIDEO_BYTES || 2 * 1024 * 1024 * 1024);
export const MAX_DOCUMENT_BYTES = Number(process.env.MAX_DOCUMENT_BYTES || 25 * 1024 * 1024);
export const MAX_IMAGE_BYTES = Number(process.env.MAX_IMAGE_BYTES || 10 * 1024 * 1024);
