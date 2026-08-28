import { db } from '../db/index.js';
import { auditLog } from '../db/schema.js';
import type { AuthRequest } from '../middleware/auth.js';

interface AuditEntry {
    action: string;
    entityType?: string;
    entityId?: string;
    organizationId?: string | null;
    detail?: Record<string, unknown>;
}

/**
 * Records an administrative action.
 *
 * Never throws: an audit write failing must not roll back the operation the
 * user asked for. Failures are logged loudly so they surface in monitoring.
 */
export async function recordAudit(req: AuthRequest, entry: AuditEntry): Promise<void> {
    try {
        await db.insert(auditLog).values({
            actorUserId: req.user?.id ?? null,
            organizationId: entry.organizationId ?? req.user?.organizationId ?? null,
            action: entry.action,
            entityType: entry.entityType ?? null,
            entityId: entry.entityId ?? null,
            detail: entry.detail ?? null,
            ipAddress: clientIp(req),
        });
    } catch (error) {
        console.error('[audit] failed to record', entry.action, error);
    }
}

export const clientIp = (req: AuthRequest): string | null => {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.length > 0) return forwarded.split(',')[0]!.trim();
    return req.socket?.remoteAddress ?? null;
};
