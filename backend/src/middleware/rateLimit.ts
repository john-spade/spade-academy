import rateLimit from 'express-rate-limit';
import { NODE_ENV } from '../config.js';

const disabled = NODE_ENV === 'test';

/** Sign-in, registration, and token redemption. Tight, because these are guessable. */
export const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: disabled ? 0 : 20,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => disabled,
    message: { message: 'Too many attempts. Wait a few minutes and try again.' },
});

/** Everything else behind a session. Generous, but bounded. */
export const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: disabled ? 0 : 240,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => disabled,
    message: { message: 'Slow down for a moment, then try again.' },
});

/** Uploads and report exports: expensive per request. */
export const heavyLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: disabled ? 0 : 30,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => disabled,
    message: { message: 'Too many uploads in a row. Wait a moment and try again.' },
});
