import type { Request as ExpressRequest, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { eq } from 'drizzle-orm';
import { JWT_SECRET } from '../config.js';
import { db } from '../db/index.js';
import { users } from '../db/schema.js';

export type MemberRole = 'OWNER' | 'ADMIN' | 'MANAGER' | 'KNOWLEDGEABLE_CONTACT' | 'LEARNER';

export interface AuthActor {
    id: string;
    role: string;
    accountType: 'PERSONAL' | 'CORPORATE';
    organizationId: string | null;
    // Place of employment. Decides which hazard set this person is trained on.
    siteId: string | null;
    memberRole: MemberRole | null;
    mustChangePassword: boolean;
    isActive: boolean;
    locale: string;
    fullName: string;
    email: string | null;
}

export interface AuthRequest extends ExpressRequest {
    user?: AuthActor;
}

/**
 * Verifies the bearer token, then loads the current actor from the database.
 *
 * The token carries only an id and a platform role. Everything authorization
 * depends on — organization, member role, active state — is read fresh, so
 * revoking access or changing a role takes effect immediately rather than
 * whenever a week-old token happens to expire.
 */
export const authMiddleware = async (req: AuthRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ message: 'Authentication required' });
    }

    const token = authHeader.slice('Bearer '.length);

    let decoded: { id: string; role: string; typ?: string };
    try {
        decoded = jwt.verify(token, JWT_SECRET) as unknown as { id: string; role: string; typ?: string };
    } catch {
        return res.status(401).json({ message: 'Invalid or expired token' });
    }

    if (decoded.typ && decoded.typ !== 'access') {
        return res.status(401).json({ message: 'Invalid token type' });
    }

    const [actor] = await db.select({
        id: users.id,
        role: users.role,
        accountType: users.accountType,
        organizationId: users.organizationId,
        siteId: users.siteId,
        memberRole: users.memberRole,
        mustChangePassword: users.mustChangePassword,
        isActive: users.isActive,
        locale: users.locale,
        fullName: users.fullName,
        email: users.email,
    }).from(users).where(eq(users.id, decoded.id)).limit(1);

    if (!actor) return res.status(401).json({ message: 'Account no longer exists' });
    if (!actor.isActive) return res.status(403).json({ message: 'Account is deactivated' });

    req.user = actor as AuthActor;
    next();
};

/**
 * An account created by invite holds a placeholder credential. It may set a
 * password and read its own profile, and nothing else, until it does.
 */
export const requirePasswordSet = (req: AuthRequest, res: Response, next: NextFunction) => {
    if (req.user?.mustChangePassword) {
        return res.status(403).json({
            message: 'Set your password before continuing.',
            code: 'PASSWORD_CHANGE_REQUIRED',
        });
    }
    next();
};

/** Platform role gate. GUARD is the legacy spelling of EMPLOYEE. */
export const roleMiddleware = (roles: string[]) => {
    const allowed = new Set(roles.flatMap((role) => (role === 'EMPLOYEE' || role === 'GUARD' ? ['EMPLOYEE', 'GUARD'] : [role])));
    return (req: AuthRequest, res: Response, next: NextFunction) => {
        if (!req.user || !allowed.has(req.user.role)) {
            return res.status(403).json({ message: 'Insufficient permissions' });
        }
        next();
    };
};

/** Verge staff only. Distinct from an employer-side organization ADMIN. */
export const platformAdminOnly = (req: AuthRequest, res: Response, next: NextFunction) => {
    if (req.user?.role !== 'ADMIN') {
        return res.status(403).json({ message: 'Insufficient permissions' });
    }
    next();
};

/** The actor must belong to an organization, in one of the given member roles. */
export const requireMemberRole = (roles: MemberRole[]) => {
    return (req: AuthRequest, res: Response, next: NextFunction) => {
        const actor = req.user;
        if (!actor?.organizationId) {
            return res.status(404).json({ message: 'No organization for this account' });
        }
        if (!actor.memberRole || !roles.includes(actor.memberRole)) {
            return res.status(403).json({ message: 'Your role does not allow this action' });
        }
        next();
    };
};

/**
 * The organization whose data this request may touch.
 *
 * Every tenant-scoped query must filter on this rather than trusting a client
 * supplied id. Platform admins may act across tenants only by naming one
 * explicitly, which keeps the intent visible in the request and the audit log.
 */
export const tenantScope = (req: AuthRequest): { organizationId: string | null; isPlatformAdmin: boolean } => {
    const actor = req.user;
    const isPlatformAdmin = actor?.role === 'ADMIN';
    if (isPlatformAdmin) {
        const requested = (req.query.organizationId as string) || (req.body?.organizationId as string) || null;
        return { organizationId: requested, isPlatformAdmin: true };
    }
    return { organizationId: actor?.organizationId ?? null, isPlatformAdmin: false };
};
