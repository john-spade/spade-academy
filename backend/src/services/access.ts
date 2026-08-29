import { db } from '../db/index.js';
import { entitlements } from '../db/schema.js';
import { and, eq, isNull, or, gt } from 'drizzle-orm';

/**
 * Whether a personal learner may open a course for the given cycle.
 *
 * Corporate learners do not pass through here. Their employer's purchased
 * seat is their access, so an assigned employee never meets a paywall — under
 * SB 553 the training is the employer's obligation, not the worker's.
 */
export const hasEntitlement = async (userId: string, courseId: string, cycleKey: string) => {
    const [row] = await db.select({ id: entitlements.id })
        .from(entitlements)
        .where(and(
            eq(entitlements.userId, userId),
            eq(entitlements.courseId, courseId),
            eq(entitlements.cycleKey, cycleKey),
            isNull(entitlements.revokedAt),
            or(isNull(entitlements.expiresAt), gt(entitlements.expiresAt, new Date())),
        ))
        .limit(1);
    return Boolean(row);
};

/**
 * Live entitlements as a Set of `courseId:cycleKey`.
 *
 * The cycle has to be part of the key. Entitlement is per training cycle, so a
 * course-id-only check would report last year's purchase as current access and
 * show a course unlocked that enrolment then refuses.
 */
export const entitlementKey = (courseId: string, cycleKey: string) => `${courseId}:${cycleKey}`;

export const entitledCourseKeys = async (userId: string) => {
    const rows = await db.select({ courseId: entitlements.courseId, cycleKey: entitlements.cycleKey })
        .from(entitlements)
        .where(and(
            eq(entitlements.userId, userId),
            isNull(entitlements.revokedAt),
            or(isNull(entitlements.expiresAt), gt(entitlements.expiresAt, new Date())),
        ));
    return new Set(rows.map((row) => entitlementKey(row.courseId, row.cycleKey)));
};
