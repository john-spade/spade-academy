import { db } from '../db/index.js';
import {
    users, courses, certificates, enrollments, organizations, organizationMembers,
    trainingRecords, quizAttempts, quizzes, modules,
} from '../db/schema.js';
import { eq, and, count, desc, inArray, gte, sql } from 'drizzle-orm';
import type { Response } from 'express';
import type { AuthRequest } from '../middleware/auth.js';

/**
 * List price per assigned employee, per annual training cycle. Matches the
 * published price on the marketing site.
 */
const SEAT_PRICE_USD = 9.99;

/**
 * Owner's review: the commercial picture behind the platform.
 *
 * An important caveat is carried in the payload rather than left implicit.
 * Verge has no payment processor yet, so nothing here is booked revenue read
 * from an invoice or a Stripe charge. Every currency figure is *modelled* —
 * seats recorded against an organization, multiplied by list price. It tells
 * you what the current book is worth at list, not what has been collected.
 * When billing lands, these fields should be replaced by real charges.
 */
export const getBusinessReview = async (_req: AuthRequest, res: Response) => {
    try {
        const now = new Date();
        const monthAgo = new Date(now.getTime() - 30 * 24 * 3600 * 1000);
        const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);

        const orgs = await db.select({
            id: organizations.id,
            name: organizations.name,
            status: organizations.status,
            seatsPurchased: organizations.seatsPurchased,
            employeeCount: organizations.employeeCount,
            renewalMonths: organizations.renewalMonths,
            createdAt: organizations.createdAt,
        }).from(organizations).orderBy(desc(organizations.createdAt));

        // Seats actually occupied, per organization.
        const seatUsage = await db.select({
            organizationId: organizationMembers.organizationId,
            used: count(),
        }).from(organizationMembers)
            .where(inArray(organizationMembers.status, ['INVITED', 'ACTIVE']))
            .groupBy(organizationMembers.organizationId);
        const usedByOrg = new Map(seatUsage.map((row) => [row.organizationId, Number(row.used)]));

        const active = orgs.filter((org) => org.status === 'ACTIVE');
        const pending = orgs.filter((org) => org.status === 'REQUESTED');

        const seatsOf = (list: typeof orgs) => list.reduce((sum, org) => sum + org.seatsPurchased, 0);
        const contractedSeats = seatsOf(active);
        const pipelineSeats = seatsOf(pending);

        // Headcount an organization declared but has not bought seats for yet:
        // the clearest expansion signal available without a billing system.
        const unconvertedSeats = orgs.reduce(
            (sum, org) => sum + Math.max(0, org.employeeCount - org.seatsPurchased), 0,
        );

        const [
            [totalLearners], [activeLearners], [corporateLearners], [personalLearners],
            [newLearnersThisMonth], [certTotal], [certThisMonth], [recordTotal],
            [enrolledTotal], [completedTotal],
        ] = await Promise.all([
            db.select({ value: count() }).from(users).where(inArray(users.role, ['EMPLOYEE', 'GUARD'])),
            db.select({ value: count() }).from(users)
                .where(and(inArray(users.role, ['EMPLOYEE', 'GUARD']), eq(users.isActive, true))),
            db.select({ value: count() }).from(users)
                .where(and(inArray(users.role, ['EMPLOYEE', 'GUARD']), eq(users.accountType, 'CORPORATE'))),
            db.select({ value: count() }).from(users)
                .where(and(inArray(users.role, ['EMPLOYEE', 'GUARD']), eq(users.accountType, 'PERSONAL'))),
            db.select({ value: count() }).from(users)
                .where(and(inArray(users.role, ['EMPLOYEE', 'GUARD']), gte(users.createdAt, monthAgo))),
            db.select({ value: count() }).from(certificates),
            db.select({ value: count() }).from(certificates).where(gte(certificates.issuedAt, monthAgo)),
            db.select({ value: count() }).from(trainingRecords),
            db.select({ value: count() }).from(enrollments),
            db.select({ value: count() }).from(enrollments).where(eq(enrollments.status, 'COMPLETED')),
        ]);

        // ---- Monthly time series over the last 12 months -------------------
        // Small volumes, so these are aggregated in JS from raw rows rather
        // than with twelve separate grouped queries.
        const twelveMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 11, 1);

        const [certRows, userRows, orgRows, enrolRows] = await Promise.all([
            db.select({ at: certificates.issuedAt }).from(certificates),
            db.select({ at: users.createdAt }).from(users).where(inArray(users.role, ['EMPLOYEE', 'GUARD'])),
            db.select({ at: organizations.createdAt, seats: organizations.seatsPurchased, status: organizations.status })
                .from(organizations),
            db.select({ at: enrollments.enrolledAt }).from(enrollments),
        ]);

        const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

        const months: string[] = [];
        for (let i = 11; i >= 0; i -= 1) {
            months.push(monthKey(new Date(now.getFullYear(), now.getMonth() - i, 1)));
        }

        const countBy = (rows: { at: Date }[]) => {
            const map = new Map(months.map((m) => [m, 0]));
            for (const row of rows) {
                const key = monthKey(row.at);
                if (map.has(key)) map.set(key, (map.get(key) ?? 0) + 1);
            }
            return map;
        };

        const certsPer = countBy(certRows);
        const usersPer = countBy(userRows);
        const orgsPer = countBy(orgRows);
        const enrolPer = countBy(enrolRows);

        // Seats sold per month, so book value can be shown as it accumulated.
        const seatsPer = new Map(months.map((m) => [m, 0]));
        for (const row of orgRows) {
            const key = monthKey(row.at);
            if (seatsPer.has(key)) seatsPer.set(key, (seatsPer.get(key) ?? 0) + row.seats);
        }

        // Anything that happened before the window still counts toward the
        // running totals, otherwise the first month reads as a cliff.
        const before = (rows: { at: Date }[]) => rows.filter((r) => r.at < twelveMonthsAgo).length;
        let runningTrainees = before(userRows);
        let runningCerts = before(certRows);
        let runningSeats = orgRows.filter((r) => r.at < twelveMonthsAgo).reduce((sum, r) => sum + r.seats, 0);

        const monthlySeries = months.map((month) => {
            const [year, m] = month.split('-');
            runningTrainees += usersPer.get(month) ?? 0;
            runningCerts += certsPer.get(month) ?? 0;
            runningSeats += seatsPer.get(month) ?? 0;
            return {
                month,
                label: new Date(Number(year), Number(m) - 1, 1)
                    .toLocaleDateString('en-US', { month: 'short' }),
                newTrainees: usersPer.get(month) ?? 0,
                totalTrainees: runningTrainees,
                certificates: certsPer.get(month) ?? 0,
                totalCertificates: runningCerts,
                newOrganizations: orgsPer.get(month) ?? 0,
                assignments: enrolPer.get(month) ?? 0,
                seatsSold: seatsPer.get(month) ?? 0,
                // Modelled at list price; see the note on this handler.
                monthlyValueUsd: Number(((seatsPer.get(month) ?? 0) * SEAT_PRICE_USD).toFixed(2)),
                cumulativeValueUsd: Number((runningSeats * SEAT_PRICE_USD).toFixed(2)),
            };
        });

        // Per-course performance: how many are assigned, and how many finish.
        const courseRows = await db.select({
            id: courses.id,
            title: courses.title,
            isPublished: courses.isPublished,
        }).from(courses).orderBy(courses.order);

        const [enrollmentsByCourse, certsByCourse, attemptStats] = await Promise.all([
            db.select({ courseId: enrollments.courseId, total: count() })
                .from(enrollments).groupBy(enrollments.courseId),
            db.select({ courseId: certificates.courseId, total: count() })
                .from(certificates).groupBy(certificates.courseId),
            db.select({
                courseId: modules.courseId,
                attempts: count(),
                passed: sql<number>`SUM(CASE WHEN ${quizAttempts.passed} THEN 1 ELSE 0 END)`.mapWith(Number),
            }).from(quizAttempts)
                .innerJoin(quizzes, eq(quizAttempts.quizId, quizzes.id))
                .innerJoin(modules, eq(quizzes.moduleId, modules.id))
                .groupBy(modules.courseId),
        ]);

        const enrolledBy = new Map(enrollmentsByCourse.map((r) => [r.courseId, Number(r.total)]));
        const certsBy = new Map(certsByCourse.map((r) => [r.courseId, Number(r.total)]));
        const attemptsBy = new Map(attemptStats.map((r) => [r.courseId, r]));

        const coursePerformance = courseRows.map((course) => {
            const assigned = enrolledBy.get(course.id) ?? 0;
            const certified = certsBy.get(course.id) ?? 0;
            const stats = attemptsBy.get(course.id);
            const attempts = stats ? Number(stats.attempts) : 0;
            const passed = stats ? Number(stats.passed) : 0;
            return {
                courseId: course.id,
                title: course.title,
                isPublished: course.isPublished,
                assigned,
                certified,
                completionRate: assigned > 0 ? Math.round((certified / assigned) * 100) : 0,
                attempts,
                passRate: attempts > 0 ? Math.round((passed / attempts) * 100) : null,
                // Modelled at list price; see the note on this handler.
                modelledValueUsd: Number((assigned * SEAT_PRICE_USD).toFixed(2)),
            };
        });

        const topOrganizations = orgs
            .map((org) => ({
                id: org.id,
                name: org.name,
                status: org.status,
                seatsPurchased: org.seatsPurchased,
                seatsUsed: usedByOrg.get(org.id) ?? 0,
                employeeCount: org.employeeCount,
                renewalMonths: org.renewalMonths,
                createdAt: org.createdAt,
                modelledAnnualUsd: Number((org.seatsPurchased * SEAT_PRICE_USD).toFixed(2)),
            }))
            .sort((a, b) => b.seatsPurchased - a.seatsPurchased)
            .slice(0, 10);

        const enrolled = Number(enrolledTotal?.value ?? 0);
        const certified = Number(certTotal?.value ?? 0);

        res.json({
            /* Every currency figure below is modelled, not collected. */
            revenueBasis: {
                model: 'seats × list price',
                seatPriceUsd: SEAT_PRICE_USD,
                isBooked: false,
                caveat:
                    'Verge has no payment processor yet. These figures value the current book at list price; '
                    + 'they are not invoiced or collected revenue.',
            },
            revenue: {
                contractedSeats,
                pipelineSeats,
                unconvertedSeats,
                contractedAnnualUsd: Number((contractedSeats * SEAT_PRICE_USD).toFixed(2)),
                pipelineAnnualUsd: Number((pipelineSeats * SEAT_PRICE_USD).toFixed(2)),
                expansionAnnualUsd: Number((unconvertedSeats * SEAT_PRICE_USD).toFixed(2)),
            },
            trainees: {
                total: Number(totalLearners?.value ?? 0),
                active: Number(activeLearners?.value ?? 0),
                corporate: Number(corporateLearners?.value ?? 0),
                personal: Number(personalLearners?.value ?? 0),
                newThisMonth: Number(newLearnersThisMonth?.value ?? 0),
            },
            organizations: {
                total: orgs.length,
                active: active.length,
                pending: pending.length,
                suspended: orgs.filter((org) => org.status === 'SUSPENDED').length,
                seatUtilisation: contractedSeats > 0
                    ? Math.round((active.reduce((sum, org) => sum + (usedByOrg.get(org.id) ?? 0), 0) / contractedSeats) * 100)
                    : null,
            },
            delivery: {
                certificatesIssued: certified,
                certificatesThisMonth: Number(certThisMonth?.value ?? 0),
                trainingRecords: Number(recordTotal?.value ?? 0),
                enrolled,
                completed: Number(completedTotal?.value ?? 0),
                conversionRate: enrolled > 0 ? Math.round((certified / enrolled) * 100) : 0,
            },
            monthlySeries,
            coursePerformance,
            topOrganizations,
        });
    } catch (error) {
        console.error('Business review error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};
