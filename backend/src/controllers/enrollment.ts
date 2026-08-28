import { db } from '../db/index.js';
import { enrollments, courses, modules, lessons, quizzes, quizAttempts, userLessonProgress, userModuleProgress } from '../db/schema.js';
import { eq, and, count, inArray, isNotNull, ne } from 'drizzle-orm';
import type { Response } from 'express';
import type { AuthRequest } from '../middleware/auth.js';

/**
 * POST /api/enrollments
 * Personal self-service enrollment: the signed-in learner picks a published
 * course and enrolls. Corporate assignments are created by org admins.
 */
export const enrollInCourse = async (req: AuthRequest, res: Response) => {
    const userId = req.user?.id;
    const { courseId } = req.body || {};

    if (!userId) return res.status(401).json({ message: 'Unauthorized' });
    if (!courseId) return res.status(400).json({ message: 'Course ID is required' });

    try {
        const [course] = await db.select().from(courses).where(eq(courses.id, courseId)).limit(1);
        if (!course) return res.status(404).json({ message: 'Course not found' });
        if (!course.isPublished) return res.status(400).json({ message: 'This course is not available yet' });

        const [enrollment] = await db.insert(enrollments)
            .values({ userId, courseId, source: 'PERSONAL', status: 'ACTIVE' })
            .onConflictDoNothing({ target: [enrollments.userId, enrollments.courseId] })
            .returning();

        const [existing] = await db.select().from(enrollments)
            .where(and(eq(enrollments.userId, userId), eq(enrollments.courseId, courseId)))
            .limit(1);

        return res.status(enrollment ? 201 : 200).json({
            message: enrollment ? 'Enrolled successfully' : 'Already enrolled',
            enrollment: existing,
        });
    } catch (error) {
        console.error('Enroll error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

export const progressForCourse = async (userId: string, courseId: string) => {    const courseModules = await db.select({ id: modules.id, video: modules.video })
        .from(modules)
        .where(eq(modules.courseId, courseId));

    const moduleIds = courseModules.map((m) => m.id);
    const totalModules = moduleIds.length;

    let watchedModules = 0;
    if (moduleIds.length > 0) {
        const [watched] = await db.select({ count: count() })
            .from(userModuleProgress)
            .where(and(
                eq(userModuleProgress.userId, userId),
                eq(userModuleProgress.videoWatched, true),
                inArray(userModuleProgress.moduleId, moduleIds),
            ));
        watchedModules = Number(watched?.count || 0);
    }

    // Lesson-based progress when modules use ordered lessons
    const [lessonCountResult] = await db.select({ count: count() })
        .from(lessons)
        .where(inArray(lessons.moduleId, moduleIds));
    const totalLessons = Number(lessonCountResult?.count || 0);

    let completedLessons = 0;
    if (totalLessons > 0) {
        const lessonRows = await db.select({ id: lessons.id })
            .from(lessons)
            .where(inArray(lessons.moduleId, moduleIds));
        const lessonIds = lessonRows.map((l) => l.id);
        const [completed] = await db.select({ count: count() })
            .from(userLessonProgress)
            .where(and(
                eq(userLessonProgress.userId, userId),
                inArray(userLessonProgress.lessonId, lessonIds),
            ));
        completedLessons = Number(completed?.count || 0);
    }

    const quizzesRows = await db.select({ id: quizzes.id })
        .from(quizzes)
        .where(inArray(quizzes.moduleId, moduleIds));
    const quizIds = quizzesRows.map((q) => q.id);

    let passedQuizzes = 0;
    if (quizIds.length > 0) {
        const passed = await db.select({ quizId: quizAttempts.quizId })
            .from(quizAttempts)
            .where(and(
                eq(quizAttempts.userId, userId),
                eq(quizAttempts.passed, true),
                inArray(quizAttempts.quizId, quizIds),
            ));
        passedQuizzes = new Set(passed.map((q) => q.quizId)).size;
    }

    const totalCheckpoints = Math.max(totalModules, totalLessons);
    const doneCheckpoints = totalLessons > 0 ? completedLessons : watchedModules;
    const percent = totalCheckpoints > 0
        ? Math.round((doneCheckpoints / totalCheckpoints) * 100)
        : 0;

    const complete = quizIds.length > 0
        ? doneCheckpoints === totalCheckpoints && passedQuizzes === quizIds.length
        : doneCheckpoints === totalCheckpoints;

    return {
        totalModules,
        watchedModules,
        totalLessons,
        completedLessons,
        totalQuizzes: quizIds.length,
        passedQuizzes,
        completionPercent: percent,
        isComplete: complete,
    };
};

/**
 * GET /api/enrollments/me
 * The learner's enrollments with course details and live progress.
 */
export const myEnrollments = async (req: AuthRequest, res: Response) => {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ message: 'Unauthorized' });

    try {
        const rows = await db.select({
            enrollmentId: enrollments.id,
            source: enrollments.source,
            status: enrollments.status,
            enrolledAt: enrollments.enrolledAt,
            completedAt: enrollments.completedAt,
            courseId: courses.id,
            courseTitle: courses.title,
            courseDescription: courses.description,
            planVersion: courses.planVersion,
            requiresAnnualRetraining: courses.requiresAnnualRetraining,
            renewalMonths: courses.renewalMonths,
            thumbnail: courses.thumbnail,
        })
            .from(enrollments)
            .innerJoin(courses, eq(enrollments.courseId, courses.id))
            .where(eq(enrollments.userId, userId))
            .orderBy(enrollments.enrolledAt);

        const result = [];
        for (const row of rows) {
            const progress = await progressForCourse(userId, row.courseId);
            result.push({ ...row, progress });
        }

        res.json({ enrollments: result });
    } catch (error) {
        console.error('My enrollments error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * GET /api/courses/published
 * Public course catalog for personal signup step 2 (pick a training path).
 * Reuses the course table but only published rows, no admin gating.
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
            order: courses.order,
        })
            .from(courses)
            .where(eq(courses.isPublished, true))
            .orderBy(courses.order);

        res.json({ courses: rows });
    } catch (error) {
        console.error('Published courses error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};
