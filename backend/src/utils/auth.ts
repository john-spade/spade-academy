import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import {
    JWT_SECRET,
    JWT_REFRESH_SECRET,
    ACCESS_TOKEN_TTL,
    REFRESH_TOKEN_TTL,
} from '../config.js';

export interface TokenSubject {
    id: string;
    role: string;
}

export const generateAccessToken = (user: TokenSubject) =>
    jwt.sign({ id: user.id, role: user.role, typ: 'access' }, JWT_SECRET, { expiresIn: ACCESS_TOKEN_TTL } as jwt.SignOptions);

export const generateRefreshToken = (user: TokenSubject) =>
    jwt.sign({ id: user.id, role: user.role, typ: 'refresh' }, JWT_REFRESH_SECRET, { expiresIn: REFRESH_TOKEN_TTL } as jwt.SignOptions);

export const verifyRefreshToken = (token: string) =>
    jwt.verify(token, JWT_REFRESH_SECRET) as unknown as { id: string; role: string; typ?: string };

export const hashPassword = async (password: string) => {
    const salt = await bcrypt.genSalt(12);
    return bcrypt.hash(password, salt);
};

export const comparePassword = async (password: string, hash: string) => bcrypt.compare(password, hash);

/**
 * Single-use credential for invites and password resets.
 *
 * The caller emails `token`; only `tokenHash` is stored. A database read
 * therefore cannot be replayed into an account takeover, which is what the
 * previous shared-default-password scheme allowed.
 */
export const createSingleUseToken = () => {
    const token = crypto.randomBytes(32).toString('base64url');
    return { token, tokenHash: hashToken(token) };
};

export const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

/** A password nobody can use: invited accounts must go through the token flow. */
export const unusablePassword = async () => hashPassword(`unusable-${crypto.randomBytes(24).toString('hex')}`);

const PASSWORD_MIN = 10;

export const validatePasswordStrength = (password: string): string | null => {
    if (typeof password !== 'string' || password.length < PASSWORD_MIN) {
        return `Password must be at least ${PASSWORD_MIN} characters.`;
    }
    if (!/[a-z]/.test(password) || !/[A-Z]/.test(password)) {
        return 'Password must include both uppercase and lowercase letters.';
    }
    if (!/[0-9]/.test(password)) {
        return 'Password must include at least one number.';
    }
    return null;
};
