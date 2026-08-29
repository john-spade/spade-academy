import { db } from '../db/index.js';
import { enrollments, courses, organizations } from '../db/schema.js';
import { eq, and } from 'drizzle-orm';
import type { Response } from 'express';
import type { AuthRequest } from '../middleware/auth.js';
import { courseCompletionState, currentCycleKey } from './progress.js';
import { hasEntitlement, entitledCourseKeys, entitlementKey } from '../services/access.js';

/**
 * POST /api/enrollments
 * Personal self-service enrollment. Corporate assignments are created by an
 * employer administrator through /api/orgs/mine/assignments instead.
 */
export const enrollInCourse = async (req: AuthRequest, res: Response) => {
    const actor = req.user!;
    const { courseId } = req.body;

    try {
        const [course] = await db.select().from(courses).where(eq(courses.id, courseId)).limit(1);
        if (!course) return res.status(404).json({ message: 'Course not found' });
        if (!course.isPublished) return res.status(400).json({ message: 'That course is not available yet.' });

        const [existing] = await db.select().from(enrollments)
            .where(and(eq(enrollments.userId, actor.id), eq(enrollments.courseId, courseId)))
            .limit(1);

        if (existing) {
            return res.json({ message: 'You are already enrolled.', enrollment: existing });
        }

        const cycleKey = currentCycleKey(course.requiresAnnualRetraining);

        // Personal accounts pay per course, per cycle. Corporate members are
        // assigned by their employer against a purchased seat and never reach
        // a paywall — under SB 553 the training is the employer's obligation.
        if (!actor.organizationId && course.priceUsdCents > 0) {
            const entitled = await hasEntitlement(actor.id, courseId, cycleKey);
            if (!entitled) {
                return res.status(402).json({
                    message: 'This course needs to be unlocked before you can start it.',
                    reason: 'PAYMENT_REQUIRED',
                    courseId,
                    priceUsdCents: course.priceUsdCents,
                });
            }
        }

        const [enrollment] = await db.insert(enrollments).values({
            userId: actor.id,
            courseId,
            source: actor.organizationId ? 'CORPORATE' : 'PERSONAL',
            status: 'ACTIVE',
            cycleKey,
        }).returning();

        return res.status(201).json({ message: `You are enrolled in ${course.title}.`, enrollment });
    } catch (error) {
        console.error('Enroll error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

/** GET /api/enrollments/me */
export const myEnrollments = async (req: AuthRequest, res: Response) => {
    const actor = req.user!;

    try {
        const rows = await db.select({
            enrollmentId: enrollments.id,
            source: enrollments.source,
            status: enrollments.status,
            cycleKey: enrollments.cycleKey,
            dueAt: enrollments.dueAt,
            enrolledAt: enrollments.enrolledAt,
            completedAt: enrollments.completedAt,
            courseId: courses.id,
            courseTitle: courses.title,
            courseDescription: courses.description,
            planVersion: courses.planVersion,
            requiresAnnualRetraining: courses.requiresAnnualRetraining,
            requiresPlanAcknowledgement: courses.requiresPlanAcknowledgement,
            renewalMonths: courses.renewalMonths,
            thumbnail: courses.thumbnail,
        }).from(enrollments)
            .innerJoin(courses, eq(enrollments.courseId, courses.id))
            .where(eq(enrollments.userId, actor.id))
            .orderBy(enrollments.enrolledAt);

        const result = await Promise.all(rows.map(async (row) => ({
            ...row,
            progress: await courseCompletionState(actor.id, row.courseId),
        })));

        res.json({ enrollments: result });
    } catch (error) {
        console.error('My enrollments error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * GET /api/enrollments/courses/published
 * Public catalog for the signup "pick a training path" step.
 */
export const publishedCourses = async (req: AuthRequest, res: Response) => {
    try {
        const rows = await db.select({
            id: courses.id,
            title: courses.title,
            description: courses.description,
            thumbnail: courses.thumbnail,
            planVersion: courses.planVersion,
            requiresAnnualRetraining: courses.requiresAnnualRetraining,
            renewalMonths: courses.renewalMonths,
            priceUsdCents: courses.priceUsdCents,
            order: courses.order,
        }).from(courses)
            .where(eq(courses.isPublished, true))
            .orderBy(courses.order);

        // This is the catalog the learner actually browses, so it has to carry
        // the same lock the enrolment gate below will apply. Corporate members
        // are never locked: their access is the seat their employer bought.
        const actor = req.user;
        const isCorporate = Boolean(actor?.organizationId);
        const isStaff = actor?.role === 'ADMIN';
        const entitled = !actor?.id || isCorporate || isStaff
            ? new Set<string>()
            : await entitledCourseKeys(actor.id);

        res.json({
            courses: rows.map((row) => ({
                ...row,
                locked: !isCorporate && !isStaff && row.priceUsdCents > 0
                    && !entitled.has(entitlementKey(row.id, currentCycleKey(row.requiresAnnualRetraining))),
            })),
        });
    } catch (error) {
        console.error('Published courses error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};
