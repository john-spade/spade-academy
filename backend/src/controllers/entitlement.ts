import { db } from '../db/index.js';
import { entitlements, courses, users } from '../db/schema.js';
import { and, eq, desc } from 'drizzle-orm';
import type { Response } from 'express';
import type { AuthRequest } from '../middleware/auth.js';
import { currentCycleKey } from './progress.js';
import { recordAudit } from '../services/audit.js';

/**
 * Grants a personal learner access to one course for the current cycle.
 *
 * This is the seam a payment provider will plug into. Today only Verge staff
 * can call it, which is how a paid unlock is issued while checkout is not yet
 * wired up; a provider webhook will later call the same path with
 * source PURCHASE and the provider's reference, and nothing else has to change.
 */
export const grantEntitlement = async (req: AuthRequest, res: Response) => {
    const actor = req.user!;
    const { userId, courseId, source, amountUsdCents, reference } = req.body || {};

    try {
        const [course] = await db.select().from(courses).where(eq(courses.id, courseId)).limit(1);
        if (!course) return res.status(404).json({ message: 'Course not found' });

        const [learner] = await db.select({ id: users.id, organizationId: users.organizationId })
            .from(users).where(eq(users.id, userId)).limit(1);
        if (!learner) return res.status(404).json({ message: 'Account not found' });
        if (learner.organizationId) {
            return res.status(400).json({
                message: 'This account belongs to an organization. Its access comes from an employer seat, not a personal unlock.',
            });
        }

        const cycleKey = currentCycleKey(course.requiresAnnualRetraining);

        const [row] = await db.insert(entitlements).values({
            userId,
            courseId,
            cycleKey,
            source: source || 'GRANT',
            amountUsdCents: Number(amountUsdCents) || 0,
            reference: reference || null,
            grantedBy: actor.id,
            expiresAt: null,
        }).onConflictDoUpdate({
            target: [entitlements.userId, entitlements.courseId, entitlements.cycleKey],
            set: { revokedAt: null, grantedAt: new Date(), grantedBy: actor.id },
        }).returning();

        await recordAudit(req, {
            action: 'entitlement.granted',
            entityType: 'course',
            entityId: courseId,
            detail: { userId, cycleKey, source: source || 'GRANT' },
        });

        return res.status(201).json({ message: 'Course unlocked for this learner.', entitlement: row });
    } catch (error) {
        console.error('Grant entitlement error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

/** Withdraws access. Completed training records are untouched. */
export const revokeEntitlement = async (req: AuthRequest, res: Response) => {
    const actor = req.user!;
    const id = req.params.id as string;

    try {
        const [row] = await db.update(entitlements)
            .set({ revokedAt: new Date() })
            .where(eq(entitlements.id, id))
            .returning();

        if (!row) return res.status(404).json({ message: 'Entitlement not found' });

        await recordAudit(req, {
            action: 'entitlement.revoked',
            entityType: 'course',
            entityId: row.courseId,
            detail: { userId: row.userId, cycleKey: row.cycleKey },
        });

        return res.json({ message: 'Access withdrawn.', entitlement: row });
    } catch (error) {
        console.error('Revoke entitlement error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

/** What the signed-in learner currently holds. */
export const myEntitlements = async (req: AuthRequest, res: Response) => {
    const actor = req.user!;
    try {
        const rows = await db.select({
            id: entitlements.id,
            courseId: entitlements.courseId,
            courseTitle: courses.title,
            cycleKey: entitlements.cycleKey,
            source: entitlements.source,
            grantedAt: entitlements.grantedAt,
            expiresAt: entitlements.expiresAt,
            revokedAt: entitlements.revokedAt,
        })
            .from(entitlements)
            .innerJoin(courses, eq(courses.id, entitlements.courseId))
            .where(and(eq(entitlements.userId, actor.id)))
            .orderBy(desc(entitlements.grantedAt));

        return res.json(rows);
    } catch (error) {
        console.error('My entitlements error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};
