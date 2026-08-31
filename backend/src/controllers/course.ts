import { db } from '../db/index.js';
import { courses, modules, lessons, quizzes, questions } from '../db/schema.js';
import { eq, count, sql } from 'drizzle-orm';
import type { Response } from 'express';
import type { AuthRequest } from '../middleware/auth.js';
import { deleteFileFromUrl } from '../utils/file.js';
import { currentCycleKey } from './progress.js';
import { entitledCourseKeys, entitlementKey } from '../services/access.js';

export const getCourses = async (req: AuthRequest, res: Response) => {
    try {
        const coursesWithCounts = await db.execute(sql`
            SELECT 
                c.id, 
                c.title, 
                c.description, 
                c.thumbnail, 
                c.certificate_template as "certificateTemplate",
                c.requires_annual_retraining as "requiresAnnualRetraining",
                c.renewal_months as "renewalMonths",
                c.plan_version as "planVersion",
                c.training_summary as "trainingSummary",
                c.training_facilitator_name as "trainingFacilitatorName",
                c.training_facilitator_qualifications as "trainingFacilitatorQualifications",
                c.company_contact_name as "companyContactName",
                c.company_contact_title as "companyContactTitle",
                c.company_contact_method as "companyContactMethod",
                c.price_usd_cents as "priceUsdCents",
                c.is_published as "isPublished", 
                c.order, 
                c.created_at as "createdAt",
                COUNT(DISTINCT m.id) as "moduleCount",
                COUNT(DISTINCT l.id) as "lessonCount"
            FROM courses c
            LEFT JOIN modules m ON c.id = m.course_id
            LEFT JOIN lessons l ON m.id = l.module_id
            WHERE 1=1
            -- Only Verge staff see drafts. GUARD is the legacy spelling of EMPLOYEE,
            -- so this tests for staff rather than listing every learner role.
            ${req.user?.role === 'ADMIN' ? sql`` : sql`AND c.is_published = true`}
            GROUP BY c.id
            ORDER BY c.order ASC
        `);

        // A corporate member's access comes from their employer's seat, so
        // nothing is ever locked for them here. Personal accounts see a lock
        // until the course is unlocked for the current cycle.
        const isCorporate = Boolean(req.user?.organizationId);
        const isStaff = req.user?.role === 'ADMIN';
        const entitled = isCorporate || isStaff || !req.user?.id
            ? new Set<string>()
            : await entitledCourseKeys(req.user.id);

        res.json(coursesWithCounts.rows.map((row: any) => {
            const priceUsdCents = Number(row.priceUsdCents ?? 0);
            // Same cycle the enrolment gate will compute, so the badge and the
            // gate can never disagree.
            const cycleKey = currentCycleKey(Boolean(row.requiresAnnualRetraining));
            const locked = !isCorporate && !isStaff && priceUsdCents > 0
                && !entitled.has(entitlementKey(row.id, cycleKey));
            return {
                ...row,
                priceUsdCents,
                moduleCount: Number(row.moduleCount),
                lessonCount: Number(row.lessonCount),
                isPublished: Boolean(row.isPublished),
                locked,
            };
        }));
    } catch (error) {
        console.error('Fetch courses error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * A course price in whole cents.
 *
 * Zero is meaningful and must survive: it is how a course is made free to
 * personal learners, so `|| default` would silently re-price it. Anything
 * that is not a non-negative whole number is rejected rather than coerced.
 */
const normalizePrice = (value: unknown): number | null => {
    if (value === undefined || value === null || value === '') return null;
    const cents = Math.round(Number(value));
    if (!Number.isFinite(cents) || cents < 0 || cents > 10_000_00) return null;
    return cents;
};

export const createCourse = async (req: AuthRequest, res: Response) => {
    const { title, description, isPublished, thumbnail, certificateTemplate, requiresAnnualRetraining, renewalMonths, planVersion, trainingSummary, trainingFacilitatorName, trainingFacilitatorQualifications, companyContactName, companyContactTitle, companyContactMethod, priceUsdCents } = req.body;

    if (!title || !description) {
        return res.status(400).json({ message: 'Title and description are required' });
    }

    try {
        const [maxOrderResult] = await db.select({ 
            maxOrder: sql<number>`MAX(${courses.order})` 
        }).from(courses);
        
        const nextOrder = (maxOrderResult?.maxOrder || 0) + 1;

        const [newCourse] = await db.insert(courses).values({
            title,
            description,
            isPublished: !!isPublished,
            thumbnail: thumbnail || null,
            certificateTemplate: certificateTemplate || null,
            requiresAnnualRetraining: !!requiresAnnualRetraining,
            renewalMonths: Number(renewalMonths) || 12,
            planVersion: planVersion || null,
            trainingSummary: trainingSummary || null,
            trainingFacilitatorName: trainingFacilitatorName || null,
            trainingFacilitatorQualifications: trainingFacilitatorQualifications || null,
            companyContactName: companyContactName || null,
            companyContactTitle: companyContactTitle || null,
            companyContactMethod: companyContactMethod || null,
            ...(normalizePrice(priceUsdCents) === null ? {} : { priceUsdCents: normalizePrice(priceUsdCents)! }),
            order: nextOrder,
        }).returning();

        res.status(201).json(newCourse);
    } catch (error) {
        console.error('Create course error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

export const updateCourse = async (req: AuthRequest, res: Response) => {
    const { id } = req.params;
    const { title, description, isPublished, thumbnail, certificateTemplate, requiresAnnualRetraining, renewalMonths, planVersion, trainingSummary, trainingFacilitatorName, trainingFacilitatorQualifications, companyContactName, companyContactTitle, companyContactMethod, priceUsdCents } = req.body;

    try {
        const updateData: any = {};
        if (title !== undefined) updateData.title = title;
        if (description !== undefined) updateData.description = description;
        if (isPublished !== undefined) updateData.isPublished = isPublished;
        if (thumbnail !== undefined) updateData.thumbnail = thumbnail;
        if (certificateTemplate !== undefined) updateData.certificateTemplate = certificateTemplate;
        if (requiresAnnualRetraining !== undefined) updateData.requiresAnnualRetraining = !!requiresAnnualRetraining;
        if (renewalMonths !== undefined) updateData.renewalMonths = Number(renewalMonths) || 12;
        if (planVersion !== undefined) updateData.planVersion = planVersion || null;
        if (priceUsdCents !== undefined) {
            const cents = normalizePrice(priceUsdCents);
            if (cents === null) {
                return res.status(400).json({ message: 'Price must be a whole number of cents between 0 and 1,000,000.' });
            }
            updateData.priceUsdCents = cents;
        }
        if (trainingSummary !== undefined) updateData.trainingSummary = trainingSummary || null;
        if (trainingFacilitatorName !== undefined) updateData.trainingFacilitatorName = trainingFacilitatorName || null;
        if (trainingFacilitatorQualifications !== undefined) updateData.trainingFacilitatorQualifications = trainingFacilitatorQualifications || null;
        if (companyContactName !== undefined) updateData.companyContactName = companyContactName || null;
        if (companyContactTitle !== undefined) updateData.companyContactTitle = companyContactTitle || null;
        if (companyContactMethod !== undefined) updateData.companyContactMethod = companyContactMethod || null;

        const courseId = id as string;

        const [oldCourse] = await db.select()
            .from(courses)
            .where(eq(courses.id, courseId))
            .limit(1);

        const [updatedCourse] = await db.update(courses)
            .set(updateData)
            .where(eq(courses.id, courseId))
            .returning();

        if (!updatedCourse) {
            return res.status(404).json({ message: 'Course not found' });
        }

        if (thumbnail && oldCourse?.thumbnail && oldCourse.thumbnail !== thumbnail) {
            deleteFileFromUrl(oldCourse.thumbnail);
        }

        res.json(updatedCourse);
    } catch (error) {
        console.error('Update course error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

export const deleteCourse = async (req: AuthRequest, res: Response) => {
    const { id } = req.params;

    try {
        const courseId = id as string;

        // 1. Fetch course
        const [courseToDelete] = await db.select()
            .from(courses)
            .where(eq(courses.id, courseId))
            .limit(1);

        if (!courseToDelete) {
            return res.status(404).json({ message: 'Course not found' });
        }

        // 2. Fetch all modules for this course
        const courseModules = await db.select({
            id: modules.id,
            video: modules.video
        }).from(modules).where(eq(modules.courseId, courseId));

        const moduleIds = courseModules.map(m => m.id);

        if (moduleIds.length > 0) {
            // 3. Fetch all quizzes for these modules
            const courseQuizzes = await db.select({ id: quizzes.id })
                .from(quizzes)
                .where(sql`${quizzes.moduleId} = ANY(ARRAY[${sql.join(moduleIds.map(id => sql`${id}::uuid`), sql`, `)}])`);

            const quizIds = courseQuizzes.map(q => q.id);

            if (quizIds.length > 0) {
                // 4. Delete quiz attempts
                await db.execute(sql`
                    DELETE FROM quiz_attempts 
                    WHERE quiz_id = ANY(ARRAY[${sql.join(quizIds.map(id => sql`${id}::uuid`), sql`, `)}])
                `);

                // 5. Delete questions
                await db.execute(sql`
                    DELETE FROM questions 
                    WHERE quiz_id = ANY(ARRAY[${sql.join(quizIds.map(id => sql`${id}::uuid`), sql`, `)}])
                `);

                // 6. Delete quizzes
                await db.execute(sql`
                    DELETE FROM quizzes 
                    WHERE id = ANY(ARRAY[${sql.join(quizIds.map(id => sql`${id}::uuid`), sql`, `)}])
                `);
            }

            // 7. Delete user module progress
            await db.execute(sql`
                DELETE FROM user_module_progress 
                WHERE module_id = ANY(ARRAY[${sql.join(moduleIds.map(id => sql`${id}::uuid`), sql`, `)}])
            `);

            // 8. Delete lessons
            await db.execute(sql`
                DELETE FROM lessons 
                WHERE module_id = ANY(ARRAY[${sql.join(moduleIds.map(id => sql`${id}::uuid`), sql`, `)}])
            `);

            // 9. Delete video files
            for (const mod of courseModules) {
                if (mod.video) deleteFileFromUrl(mod.video);
            }

            // 10. Delete modules
            await db.execute(sql`
                DELETE FROM modules 
                WHERE course_id = ${courseId}::uuid
            `);
        }

        // 11. Delete certificates for this course
        await db.execute(sql`
            DELETE FROM certificates 
            WHERE course_id = ${courseId}::uuid
        `);

        // 12. Finally delete the course
        const [deletedCourse] = await db.delete(courses)
            .where(eq(courses.id, courseId))
            .returning();

        // 13. Delete thumbnail file
        if (deletedCourse?.thumbnail) {
            deleteFileFromUrl(deletedCourse.thumbnail);
        }

        return res.json({ message: 'Course deleted successfully' });
    } catch (error) {
        console.error('Delete course error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
}
