import { db } from '../db/index.js';
import {
    users, courses, certificates, enrollments, organizations, organizationMembers,
    trainingRecords, companyQuestions, planDocuments, planDocumentVersions,
    planAcknowledgements, quizAttempts, notifications,
} from '../db/schema.js';
import { eq, and, count, desc, inArray, gte } from 'drizzle-orm';
import type { Response } from 'express';
import type { AuthRequest } from '../middleware/auth.js';
import { courseCompletionState } from './progress.js';

/**
 * Verge staff overview. Platform-wide by design — this is the operator's own
 * dashboard, not a customer's.
 */
export const getDashboardStats = async (_req: AuthRequest, res: Response) => {
    try {
        const [[employees], [orgs], [courseCount], [certCount], [recordCount]] = await Promise.all([
            db.select({ value: count() }).from(users).where(eq(users.isActive, true)),
            db.select({ value: count() }).from(organizations),
            db.select({ value: count() }).from(courses).where(eq(courses.isPublished, true)),
            db.select({ value: count() }).from(certificates),
            db.select({ value: count() }).from(trainingRecords),
        ]);

        const recentOrgs = await db.select({
            id: organizations.id, name: organizations.name, status: organizations.status,
            employeeCount: organizations.employeeCount, seatsPurchased: organizations.seatsPurchased,
            createdAt: organizations.createdAt,
        }).from(organizations).orderBy(desc(organizations.createdAt)).limit(8);

        const recentSignups = await db.select({
            id: users.id, fullName: users.fullName, email: users.email,
            accountType: users.accountType, createdAt: users.createdAt,
        }).from(users).orderBy(desc(users.createdAt)).limit(8);

        const [enrollmentCount] = await db.select({ value: count() }).from(enrollments);
        const [completedCount] = await db.select({ value: count() }).from(enrollments)
            .where(eq(enrollments.status, 'COMPLETED'));

        res.json({
            activeEmployees: Number(employees?.value ?? 0),
            organizations: Number(orgs?.value ?? 0),
            publishedCourses: Number(courseCount?.value ?? 0),
            certificatesIssued: Number(certCount?.value ?? 0),
            trainingRecords: Number(recordCount?.value ?? 0),
            completionRate: Number(enrollmentCount?.value ?? 0) > 0
                ? Math.round((Number(completedCount?.value ?? 0) / Number(enrollmentCount!.value)) * 100)
                : 0,
            recentOrganizations: recentOrgs,
            recentSignups,
        });
    } catch (error) {
        console.error('Dashboard stats error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * PERSONAL dashboard.
 *
 * One employee's own training: what is assigned, what is due, what is done,
 * and anything blocking them from starting. Corporate members see this too —
 * it is their learner view, separate from the employer view below.
 */
export const getEmployeeDashboardStats = async (req: AuthRequest, res: Response) => {
    const actor = req.user!;

    try {
        const rows = await db.select({
            enrollmentId: enrollments.id,
            courseId: courses.id,
            courseTitle: courses.title,
            courseDescription: courses.description,
            thumbnail: courses.thumbnail,
            status: enrollments.status,
            source: enrollments.source,
            dueAt: enrollments.dueAt,
            cycleKey: enrollments.cycleKey,
            enrolledAt: enrollments.enrolledAt,
            requiresAnnualRetraining: courses.requiresAnnualRetraining,
            requiresPlanAcknowledgement: courses.requiresPlanAcknowledgement,
        }).from(enrollments)
            .innerJoin(courses, eq(enrollments.courseId, courses.id))
            .where(eq(enrollments.userId, actor.id))
            .orderBy(enrollments.enrolledAt);

        const myCerts = await db.select({
            courseId: certificates.courseId,
            certCode: certificates.certCode,
            issuedAt: certificates.issuedAt,
            expiresAt: certificates.expiresAt,
            imageUrl: certificates.imageUrl,
        }).from(certificates).where(eq(certificates.userId, actor.id));
        const certByCourse = new Map(myCerts.map((c) => [c.courseId, c]));

        // Is anything blocking a start? Employees of an organization must sign
        // off on the current written plan first.
        let planBlock: { required: boolean; outstandingCount: number } = { required: false, outstandingCount: 0 };
        if (actor.organizationId) {
            const docs = await db.select({ currentVersionId: planDocuments.currentVersionId })
                .from(planDocuments)
                .where(and(eq(planDocuments.organizationId, actor.organizationId), eq(planDocuments.kind, 'WVPP')));
            const versionIds = docs.map((d) => d.currentVersionId).filter(Boolean) as string[];
            if (versionIds.length) {
                const acks = await db.select({ id: planAcknowledgements.id }).from(planAcknowledgements)
                    .where(and(
                        eq(planAcknowledgements.userId, actor.id),
                        inArray(planAcknowledgements.planDocumentVersionId, versionIds),
                    ));
                const outstanding = versionIds.length - acks.length;
                planBlock = { required: outstanding > 0, outstandingCount: Math.max(0, outstanding) };
            }
        }

        const now = new Date();
        const assignments = await Promise.all(rows.map(async (row) => {
            const state = await courseCompletionState(actor.id, row.courseId);
            const cert = certByCourse.get(row.courseId) ?? null;
            return {
                ...row,
                progress: {
                    totalModules: state.totalGates,
                    completedModules: state.clearedGates,
                    completionPercent: state.completionPercent,
                    isComplete: state.isComplete,
                    nextModule: state.modules.find((m) => m.gated && !m.complete)?.title ?? null,
                },
                certificate: cert,
                overdue: Boolean(row.dueAt && !cert && row.dueAt < now),
                expiringSoon: Boolean(cert?.expiresAt && cert.expiresAt > now
                    && cert.expiresAt.getTime() - now.getTime() < 60 * 24 * 3600 * 1000),
            };
        }));

        const [unread] = await db.select({ value: count() }).from(notifications)
            .where(and(eq(notifications.userId, actor.id), eq(notifications.isRead, false)));

        const [attempts] = await db.select({ value: count() }).from(quizAttempts)
            .where(eq(quizAttempts.userId, actor.id));

        res.json({
            employee: {
                fullName: actor.fullName,
                jobTitle: null,
                accountType: actor.accountType,
                memberRole: actor.memberRole,
                locale: actor.locale,
            },
            summary: {
                assigned: assignments.length,
                completed: assignments.filter((a) => a.progress.isComplete).length,
                inProgress: assignments.filter((a) => !a.progress.isComplete && a.progress.completionPercent > 0).length,
                notStarted: assignments.filter((a) => a.progress.completionPercent === 0).length,
                overdue: assignments.filter((a) => a.overdue).length,
                expiringSoon: assignments.filter((a) => a.expiringSoon).length,
                certificates: myCerts.length,
                quizAttempts: Number(attempts?.value ?? 0),
                unreadNotifications: Number(unread?.value ?? 0),
            },
            planAcknowledgement: planBlock,
            assignments,
        });
    } catch (error) {
        console.error('Employee dashboard error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * CORPORATE dashboard.
 *
 * The employer's workforce view: seats, roster health, completion by job
 * title, overdue people, plan sign-off status, and the question queue. This is
 * the Live Audit Dashboard the marketing site promises.
 */
export const getCorporateDashboard = async (req: AuthRequest, res: Response) => {
    const actor = req.user!;
    const orgId = actor.organizationId!;

    try {
        const [org] = await db.select().from(organizations).where(eq(organizations.id, orgId)).limit(1);
        if (!org) return res.status(404).json({ message: 'Organization not found' });

        const members = await db.select({
            userId: users.id,
            fullName: users.fullName,
            email: users.email,
            jobTitle: users.jobTitle,
            locale: users.locale,
            memberRole: organizationMembers.memberRole,
            membershipStatus: organizationMembers.status,
            pendingPasswordSetup: users.mustChangePassword,
            lastLoginAt: users.lastLoginAt,
        }).from(organizationMembers)
            .innerJoin(users, eq(organizationMembers.userId, users.id))
            .where(and(
                eq(organizationMembers.organizationId, orgId),
                inArray(organizationMembers.status, ['INVITED', 'ACTIVE']),
            ));

        const memberIds = members.map((m) => m.userId);

        const [assignmentRows, certRows, questionRows, planDocs] = await Promise.all([
            memberIds.length ? db.select({
                userId: enrollments.userId,
                courseId: courses.id,
                courseTitle: courses.title,
                status: enrollments.status,
                dueAt: enrollments.dueAt,
            }).from(enrollments)
                .innerJoin(courses, eq(enrollments.courseId, courses.id))
                .where(inArray(enrollments.userId, memberIds)) : [],
            memberIds.length ? db.select({
                userId: certificates.userId, courseId: certificates.courseId,
                issuedAt: certificates.issuedAt, expiresAt: certificates.expiresAt,
            }).from(certificates).where(inArray(certificates.userId, memberIds)) : [],
            db.select({ id: companyQuestions.id, status: companyQuestions.status })
                .from(companyQuestions).where(eq(companyQuestions.organizationId, orgId)),
            db.select({
                id: planDocuments.id, title: planDocuments.title,
                currentVersionId: planDocuments.currentVersionId,
                versionLabel: planDocumentVersions.versionLabel,
                publishedAt: planDocumentVersions.createdAt,
            }).from(planDocuments)
                .leftJoin(planDocumentVersions, eq(planDocuments.currentVersionId, planDocumentVersions.id))
                .where(and(eq(planDocuments.organizationId, orgId), eq(planDocuments.kind, 'WVPP'))),
        ]);

        const certKeys = new Set(certRows.map((c) => `${c.userId}:${c.courseId}`));
        const now = new Date();

        // Completion by job title — the corporate view your team asked for, so
        // an administrator can see which roles are lagging rather than only a
        // flat roster.
        const byJobTitle = new Map<string, { jobTitle: string; assigned: number; complete: number; overdue: number; people: number }>();
        for (const member of members) {
            const title = member.jobTitle?.trim() || 'No job title recorded';
            const bucket = byJobTitle.get(title) ?? { jobTitle: title, assigned: 0, complete: 0, overdue: 0, people: 0 };
            bucket.people += 1;
            for (const row of assignmentRows.filter((r) => r.userId === member.userId)) {
                bucket.assigned += 1;
                const done = certKeys.has(`${row.userId}:${row.courseId}`);
                if (done) bucket.complete += 1;
                else if (row.dueAt && row.dueAt < now) bucket.overdue += 1;
            }
            byJobTitle.set(title, bucket);
        }

        const currentVersionIds = planDocs.map((d) => d.currentVersionId).filter(Boolean) as string[];
        const acks = currentVersionIds.length && memberIds.length
            ? await db.select({ userId: planAcknowledgements.userId }).from(planAcknowledgements)
                .where(and(
                    eq(planAcknowledgements.organizationId, orgId),
                    inArray(planAcknowledgements.planDocumentVersionId, currentVersionIds),
                ))
            : [];
        const acknowledgedUserIds = new Set(acks.map((a) => a.userId));

        const totalAssignments = assignmentRows.length;
        const completedAssignments = assignmentRows.filter((r) => certKeys.has(`${r.userId}:${r.courseId}`)).length;
        const overdueAssignments = assignmentRows.filter(
            (r) => !certKeys.has(`${r.userId}:${r.courseId}`) && r.dueAt && r.dueAt < now,
        ).length;

        const expiringCerts = certRows.filter(
            (c) => c.expiresAt && c.expiresAt > now && c.expiresAt.getTime() - now.getTime() < 60 * 24 * 3600 * 1000,
        ).length;

        const seatsUsed = members.length;

        res.json({
            organization: {
                id: org.id,
                name: org.name,
                status: org.status,
                planVersion: org.planVersion,
                renewalMonths: org.renewalMonths,
                defaultLocale: org.defaultLocale,
                seatsPurchased: org.seatsPurchased,
                seatsUsed,
                seatsRemaining: org.seatsPurchased > 0 ? Math.max(0, org.seatsPurchased - seatsUsed) : null,
            },
            myRole: actor.memberRole,
            summary: {
                people: members.length,
                awaitingSetup: members.filter((m) => m.pendingPasswordSetup).length,
                assignments: totalAssignments,
                completed: completedAssignments,
                overdue: overdueAssignments,
                completionRate: totalAssignments > 0 ? Math.round((completedAssignments / totalAssignments) * 100) : 0,
                expiringSoon: expiringCerts,
                openQuestions: questionRows.filter((q) => q.status === 'OPEN').length,
                planSignedOff: acknowledgedUserIds.size,
                planOutstanding: currentVersionIds.length ? members.length - acknowledgedUserIds.size : 0,
            },
            writtenPlan: planDocs.length ? {
                title: planDocs[0].title,
                versionLabel: planDocs[0].versionLabel,
                publishedAt: planDocs[0].publishedAt,
                published: Boolean(planDocs[0].currentVersionId),
            } : null,
            byJobTitle: Array.from(byJobTitle.values()).sort((a, b) => b.assigned - a.assigned),
            needsAttention: members
                .map((member) => {
                    const mine = assignmentRows.filter((r) => r.userId === member.userId);
                    const outstanding = mine.filter((r) => !certKeys.has(`${r.userId}:${r.courseId}`));
                    const overdue = outstanding.filter((r) => r.dueAt && r.dueAt < now);
                    return {
                        userId: member.userId,
                        fullName: member.fullName,
                        jobTitle: member.jobTitle,
                        email: member.email,
                        awaitingSetup: member.pendingPasswordSetup,
                        planSignedOff: currentVersionIds.length ? acknowledgedUserIds.has(member.userId) : null,
                        outstanding: outstanding.length,
                        overdue: overdue.length,
                    };
                })
                .filter((row) => row.awaitingSetup || row.overdue > 0 || row.planSignedOff === false)
                .sort((a, b) => b.overdue - a.overdue)
                .slice(0, 25),
        });
    } catch (error) {
        console.error('Corporate dashboard error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};
