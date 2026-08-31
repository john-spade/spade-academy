import { db } from '../db/index.js';
import {
    userModuleProgress, userLessonProgress, modules, lessons, courses,
    quizzes, quizAttempts, certificates, enrollments, planDocuments,
    planDocumentVersions, planAcknowledgements, companyQuestions,
    interactionOffers, users, siteHazards, siteHazardAcknowledgements,
} from '../db/schema.js';
import { eq, and, count, inArray, desc, isNull } from 'drizzle-orm';
import { generateCertificateLogic } from './certificate.js';
import { hazardSetHash } from './site.js';
import type { Response } from 'express';
import type { AuthRequest } from '../middleware/auth.js';

/**
 * Fraction of a module's runtime that must actually be watched.
 *
 * Not 100%: trailing credits, a paused final second, and player rounding all
 * legitimately fall short. 90% is high enough that the video was seen and low
 * enough that honest learners are not blocked.
 */
const REQUIRED_WATCH_RATIO = 0.9;

/** Longest heartbeat gap we will credit, so a tab left open earns nothing. */
const MAX_HEARTBEAT_CREDIT_SECONDS = 90;

/** The learner must be enrolled before any progress is recorded. */
const requireEnrollment = async (userId: string, courseId: string) => {
    const [enrollment] = await db.select({ id: enrollments.id, status: enrollments.status })
        .from(enrollments)
        .where(and(eq(enrollments.userId, userId), eq(enrollments.courseId, courseId)))
        .limit(1);
    return enrollment && enrollment.status !== 'WITHDRAWN' ? enrollment : null;
};

/**
 * Employees of an organization must sign off on the current written plan
 * before any progress counts, when the course requires it.
 */
const planSatisfied = async (userId: string, organizationId: string | null, courseId: string) => {
    if (!organizationId) return true;

    const [course] = await db.select({ requiresPlanAcknowledgement: courses.requiresPlanAcknowledgement })
        .from(courses).where(eq(courses.id, courseId)).limit(1);
    if (!course?.requiresPlanAcknowledgement) return true;

    const docs = await db.select({ currentVersionId: planDocuments.currentVersionId })
        .from(planDocuments)
        .where(and(eq(planDocuments.organizationId, organizationId), eq(planDocuments.kind, 'WVPP')));

    const versionIds = docs.map((d) => d.currentVersionId).filter(Boolean) as string[];
    // No plan published yet: the employer, not the employee, is the blocker.
    if (versionIds.length === 0) return true;

    const acks = await db.select({ id: planAcknowledgements.id })
        .from(planAcknowledgements)
        .where(and(
            eq(planAcknowledgements.userId, userId),
            inArray(planAcknowledgements.planDocumentVersionId, versionIds),
        ));

    return acks.length >= versionIds.length;
};

/**
 * POST /api/progress/video-watched
 *
 * Heartbeat from the course player. The client proposes a position; the server
 * decides what that is worth. Watched time accumulates only in increments the
 * wall clock could actually have produced, and a module completes only when
 * accumulated time approaches its declared duration — so declaring completion
 * from the client no longer issues a certificate.
 */
export const updateVideoProgress = async (req: AuthRequest, res: Response) => {
    const { moduleId, lastPosition } = req.body;
    const actor = req.user;

    if (!actor) return res.status(401).json({ message: 'Unauthorized' });
    if (!moduleId) return res.status(400).json({ message: 'Module ID is required' });

    try {
        const [module] = await db.select({
            id: modules.id, courseId: modules.courseId, duration: modules.duration, video: modules.video,
        }).from(modules).where(eq(modules.id, moduleId)).limit(1);
        if (!module) return res.status(404).json({ message: 'Module not found' });

        if (!(await requireEnrollment(actor.id, module.courseId))) {
            return res.status(403).json({ message: 'You are not enrolled in this course.' });
        }
        if (!(await planSatisfied(actor.id, actor.organizationId, module.courseId))) {
            return res.status(403).json({
                message: 'Review and sign off on your workplace plan before starting this training.',
                code: 'PLAN_ACKNOWLEDGEMENT_REQUIRED',
            });
        }

        const position = Math.max(0, Math.floor(Number(lastPosition) || 0));
        const now = new Date();

        const [existing] = await db.select().from(userModuleProgress)
            .where(and(eq(userModuleProgress.userId, actor.id), eq(userModuleProgress.moduleId, moduleId)))
            .limit(1);

        if (!existing) {
            await db.insert(userModuleProgress).values({
                userId: actor.id,
                moduleId,
                videoWatched: false,
                lastPosition: position,
                watchedSeconds: 0,
                firstSeenAt: now,
            });
            return res.json({ videoWatched: false, watchedSeconds: 0, requiredSeconds: requiredSeconds(module.duration) });
        }

        if (existing.videoWatched) {
            return res.json({ videoWatched: true, watchedSeconds: existing.watchedSeconds, alreadyComplete: true });
        }

        // Credit the smaller of: how far the player advanced, and how much real
        // time has passed since the last heartbeat. Seeking forward therefore
        // moves the marker but earns no watch credit.
        const elapsedRealSeconds = Math.max(0, Math.floor((now.getTime() - existing.updatedAt.getTime()) / 1000));
        const playerAdvance = Math.max(0, position - existing.lastPosition);
        const credit = Math.min(playerAdvance, elapsedRealSeconds, MAX_HEARTBEAT_CREDIT_SECONDS);

        const watchedSeconds = existing.watchedSeconds + credit;
        const needed = requiredSeconds(module.duration);
        const nowComplete = watchedSeconds >= needed;

        await db.update(userModuleProgress).set({
            lastPosition: position,
            watchedSeconds,
            videoWatched: nowComplete,
            completedAt: nowComplete ? now : null,
            updatedAt: now,
        }).where(eq(userModuleProgress.id, existing.id));

        if (nowComplete) {
            await checkAndGenerateCertificate(actor.id, module.courseId)
                .catch((error) => console.log('[CertCheck] not ready:', error.message));
        }

        return res.json({
            videoWatched: nowComplete,
            watchedSeconds,
            requiredSeconds: needed,
            creditedSeconds: credit,
        });
    } catch (error) {
        console.error('Update video progress error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * A module with no recorded duration cannot be verified by time, so it falls
 * back to a nominal five minutes rather than completing instantly.
 */
const requiredSeconds = (duration: number) =>
    Math.max(1, Math.floor((duration > 0 ? duration : 300) * REQUIRED_WATCH_RATIO));

/**
 * The single definition of course completion.
 *
 * The previous build had two: one counted only modules carrying a video and
 * ignored lessons, the other preferred lessons — so a lesson-only course could
 * show 100% while never issuing a certificate. Here, a module counts as done
 * when its lessons are all complete (if it has lessons) or its video is
 * verified watched (if it has one); a module with neither is informational and
 * does not gate anything.
 */
/**
 * The two employer-specific gates, evaluated for corporate learners only.
 *
 * A personal learner has no employer plan and no designated contact, so
 * neither gate can be satisfied or meaningfully required of them — under
 * SB 553 both duties sit with the employer, not the worker.
 *
 *  - Employer-specific: the learner signed off on the plan version currently
 *    published by their organization. Signing an old version does not count;
 *    a revision is exactly when retraining is triggered.
 *  - Interactivity: a question was asked and answered by the organization's
 *    contact, or the learner explicitly attested they had none while the
 *    contact's availability was on screen.
 */
export /**
 * The interactivity gate, evaluated the same way for both account types.
 *
 * SB 553 asks for an opportunity to ask questions of someone knowledgeable
 * about the plan. That opportunity is owed to a personal learner as much as
 * to an employee — the difference is only who answers: the employer's own
 * designated person, or Spade Security as the training provider when there
 * is no employer.
 */
const interactivityState = async (userId: string, courseId: string, hasEmployer: boolean) => {
    const [coursePolicy] = await db.select({
        qaPolicy: courses.qaPolicy,
        qaBlocksCompletion: courses.qaBlocksCompletion,
    }).from(courses).where(eq(courses.id, courseId)).limit(1);

    const policy = coursePolicy?.qaPolicy ?? 'OFFER';
    const responderScope = hasEmployer ? ('EMPLOYER' as const) : ('PLATFORM' as const);

    if (policy === 'NONE') {
        return {
            qaPolicy: policy, responderScope,
            interactivityApplies: false,
            interactionSatisfied: true,
            pendingEmployerResponse: false,
        };
    }

    const [answered] = await db.select({ id: companyQuestions.id })
        .from(companyQuestions)
        .where(and(
            eq(companyQuestions.userId, userId),
            eq(companyQuestions.courseId, courseId),
            eq(companyQuestions.status, 'ANSWERED'),
        )).limit(1);

    const [attested] = await db.select({ id: interactionOffers.id })
        .from(interactionOffers)
        .where(and(
            eq(interactionOffers.userId, userId),
            eq(interactionOffers.courseId, courseId),
            eq(interactionOffers.attestedNoQuestions, true),
        )).limit(1);

    // A question still waiting on whoever it was routed to.
    const [waiting] = await db.select({ id: companyQuestions.id })
        .from(companyQuestions)
        .where(and(
            eq(companyQuestions.userId, userId),
            eq(companyQuestions.courseId, courseId),
            inArray(companyQuestions.status, ['OPEN', 'IN_PROGRESS']),
        )).limit(1);

    // Asking is a deliberate act that outranks any earlier attestation: once
    // someone has raised a question, "I have no questions" is no longer true,
    // and the certificate waits for a reply.
    const pendingEmployerResponse = policy === 'PLAN_CONTACT'
        && coursePolicy?.qaBlocksCompletion === true
        && Boolean(waiting);

    return {
        qaPolicy: policy,
        responderScope,
        interactivityApplies: true,
        interactionSatisfied: (Boolean(answered) || Boolean(attested)) && !pendingEmployerResponse,
        pendingEmployerResponse,
    };
};

const employerGateState = async (userId: string, courseId: string, requiresPlanAck: boolean) => {
    const [learner] = await db.select({ organizationId: users.organizationId, siteId: users.siteId })
        .from(users).where(eq(users.id, userId)).limit(1);

    const organizationId = learner?.organizationId ?? null;
    if (!organizationId) {
        // No employer means no written plan and no site hazards to sign off.
        // The opportunity to ask questions is still owed, answered by Spade
        // Security as the training provider.
        const interactivity = await interactivityState(userId, courseId, false);
        return {
            applies: false, planAcknowledged: true, hazardsAcknowledged: true,
            siteAssigned: true, currentPlanVersionId: null,
            ...interactivity,
        };
    }

    // Current published plan version for this organization, if any.
    let currentPlanVersionId: string | null = null;
    if (requiresPlanAck) {
        const [version] = await db.select({ id: planDocumentVersions.id })
            .from(planDocumentVersions)
            .innerJoin(planDocuments, eq(planDocuments.id, planDocumentVersions.planDocumentId))
            .where(and(
                eq(planDocuments.organizationId, organizationId),
                eq(planDocuments.kind, 'WVPP'),
            ))
            // Highest version number is the plan currently in force.
            .orderBy(desc(planDocumentVersions.versionNumber))
            .limit(1);
        currentPlanVersionId = version?.id ?? null;
    }

    let planAcknowledged = true;
    if (requiresPlanAck) {
        if (!currentPlanVersionId) {
            // The employer has not published a plan, so the learner cannot have
            // been trained on it. This is the employer's gap, not the learner's,
            // but the certificate must not claim otherwise.
            planAcknowledged = false;
        } else {
            const [ack] = await db.select({ id: planAcknowledgements.id })
                .from(planAcknowledgements)
                .where(and(
                    eq(planAcknowledgements.userId, userId),
                    eq(planAcknowledgements.planDocumentVersionId, currentPlanVersionId),
                ))
                .limit(1);
            planAcknowledged = Boolean(ack);
        }
    }

    /*
     * Site hazards. The employer-specific duty is not satisfied by the written
     * plan alone — the assessment is site-specific, so the learner has to have
     * signed off on the hazards where they actually work. Matching on the live
     * hazard-set fingerprint means a newly added hazard reopens this gate
     * without anything else having to notice.
     */
    let hazardsAcknowledged = true;
    let siteAssigned = true;
    if (requiresPlanAck) {
        if (!learner?.siteId) {
            // Nobody can be trained on the hazards of a site they have not been
            // assigned to. That is the employer's gap to close.
            siteAssigned = false;
            hazardsAcknowledged = false;
        } else {
            const hazards = await db.select({
                id: siteHazards.id,
                hazardText: siteHazards.hazardText,
                correctiveMeasure: siteHazards.correctiveMeasure,
            }).from(siteHazards)
                .where(and(eq(siteHazards.siteId, learner.siteId), isNull(siteHazards.retiredAt)));

            if (hazards.length === 0) {
                hazardsAcknowledged = false;
            } else {
                const [ack] = await db.select({ id: siteHazardAcknowledgements.id })
                    .from(siteHazardAcknowledgements)
                    .where(and(
                        eq(siteHazardAcknowledgements.userId, userId),
                        eq(siteHazardAcknowledgements.siteId, learner.siteId),
                        eq(siteHazardAcknowledgements.hazardSetHash, hazardSetHash(hazards)),
                    )).limit(1);
                hazardsAcknowledged = Boolean(ack);
            }
        }
    }

    const interactivity = await interactivityState(userId, courseId, true);

    return {
        applies: true,
        planAcknowledged,
        hazardsAcknowledged,
        siteAssigned,
        currentPlanVersionId,
        ...interactivity,
    };
};

export const courseCompletionState = async (userId: string, courseId: string) => {
    const courseModules = await db.select({
        id: modules.id, video: modules.video, duration: modules.duration, title: modules.title, order: modules.order,
    }).from(modules).where(eq(modules.courseId, courseId)).orderBy(modules.order);

    const moduleIds = courseModules.map((m) => m.id);
    if (moduleIds.length === 0) {
        return { totalGates: 0, clearedGates: 0, completionPercent: 0, isComplete: false, modules: [], totalQuizzes: 0, passedQuizzes: 0 };
    }

    const [lessonRows, progressRows, completedLessonRows, quizRows] = await Promise.all([
        db.select({ id: lessons.id, moduleId: lessons.moduleId }).from(lessons).where(inArray(lessons.moduleId, moduleIds)),
        db.select({ moduleId: userModuleProgress.moduleId, videoWatched: userModuleProgress.videoWatched, watchedSeconds: userModuleProgress.watchedSeconds })
            .from(userModuleProgress)
            .where(and(eq(userModuleProgress.userId, userId), inArray(userModuleProgress.moduleId, moduleIds))),
        db.select({ lessonId: userLessonProgress.lessonId }).from(userLessonProgress).where(eq(userLessonProgress.userId, userId)),
        db.select({ id: quizzes.id, moduleId: quizzes.moduleId }).from(quizzes).where(inArray(quizzes.moduleId, moduleIds)),
    ]);

    const completedLessonIds = new Set(completedLessonRows.map((r) => r.lessonId));
    const progressByModule = new Map(progressRows.map((r) => [r.moduleId, r]));

    const quizIds = quizRows.map((q) => q.id);
    const passedQuizIds = quizIds.length
        ? new Set((await db.select({ quizId: quizAttempts.quizId }).from(quizAttempts)
            .where(and(
                eq(quizAttempts.userId, userId),
                eq(quizAttempts.passed, true),
                inArray(quizAttempts.quizId, quizIds),
            ))).map((r) => r.quizId))
        : new Set<string>();

    const moduleStates = courseModules.map((module) => {
        const moduleLessons = lessonRows.filter((l) => l.moduleId === module.id);
        const progress = progressByModule.get(module.id);
        const quiz = quizRows.find((q) => q.moduleId === module.id);

        const contentDone = moduleLessons.length > 0
            ? moduleLessons.every((l) => completedLessonIds.has(l.id))
            : module.video
                ? Boolean(progress?.videoWatched)
                : true;

        const quizDone = quiz ? passedQuizIds.has(quiz.id) : true;
        const gated = moduleLessons.length > 0 || Boolean(module.video) || Boolean(quiz);

        return {
            moduleId: module.id,
            title: module.title,
            order: module.order,
            lessonCount: moduleLessons.length,
            completedLessons: moduleLessons.filter((l) => completedLessonIds.has(l.id)).length,
            hasVideo: Boolean(module.video),
            videoWatched: Boolean(progress?.videoWatched),
            watchedSeconds: progress?.watchedSeconds ?? 0,
            requiredSeconds: module.video ? requiredSeconds(module.duration) : 0,
            hasQuiz: Boolean(quiz),
            quizPassed: quizDone && Boolean(quiz),
            gated,
            complete: contentDone && quizDone,
        };
    });

    const gatedModules = moduleStates.filter((m) => m.gated);
    const moduleGatesCleared = gatedModules.filter((m) => m.complete).length;
    const moduleGates = gatedModules.length;

    const [course] = await db.select({ requiresPlanAcknowledgement: courses.requiresPlanAcknowledgement })
        .from(courses).where(eq(courses.id, courseId)).limit(1);

    const employer = await employerGateState(
        userId, courseId, Boolean(course?.requiresPlanAcknowledgement),
    );

    // Content and comprehension are per module; the employer-specific and
    // interactivity gates are per course. Counting all four together is what
    // makes the progress figure mean "ready for a certificate".
    // The two are counted separately because they do not always both apply.
    // A personal learner owes the interactivity gate but has no employer plan
    // to acknowledge; counting them as one would either invent a gate they
    // cannot clear or quietly drop one they owe.
    const employerSpecific = employer.planAcknowledged && employer.hazardsAcknowledged;
    const extraGates = Number(employer.applies) + Number(employer.interactivityApplies);
    const extraCleared = (employer.applies ? Number(employerSpecific) : 0)
        + (employer.interactivityApplies ? Number(employer.interactionSatisfied) : 0);

    const totalGates = moduleGates + extraGates;
    const clearedGates = moduleGatesCleared + extraCleared;

    const isComplete = totalGates > 0 && clearedGates === totalGates;

    /**
     * Why this learner is not finished, when the only thing left is someone
     * else's action.
     *
     * Worth naming separately: "83% complete" reads as the employee's fault,
     * when in fact they have done everything asked and the employer owes them
     * an answer. Employers see the same phrase on their dashboard.
     */
    const completionState = isComplete
        ? 'COMPLETE'
        : employer.pendingEmployerResponse
            ? 'PENDING_EMPLOYER_RESPONSE'
            : 'IN_PROGRESS';

    return {
        totalGates,
        clearedGates,
        completionPercent: totalGates > 0 ? Math.round((clearedGates / totalGates) * 100) : 0,
        isComplete,
        completionState,
        totalQuizzes: quizIds.length,
        passedQuizzes: passedQuizIds.size,
        modules: moduleStates,
        employerGates: employer,
    };
};

/** GET /api/progress/my-progress — only courses the learner is enrolled in. */
export const getUserProgress = async (req: AuthRequest, res: Response) => {
    const actor = req.user;
    if (!actor) return res.status(401).json({ message: 'Unauthorized' });

    try {
        const enrolled = await db.select({
            courseId: courses.id,
            courseTitle: courses.title,
            status: enrollments.status,
            dueAt: enrollments.dueAt,
        }).from(enrollments)
            .innerJoin(courses, eq(enrollments.courseId, courses.id))
            .where(eq(enrollments.userId, actor.id));

        const progress = await Promise.all(enrolled.map(async (row) => {
            const state = await courseCompletionState(actor.id, row.courseId);
            return {
                courseId: row.courseId,
                courseTitle: row.courseTitle,
                status: row.status,
                dueAt: row.dueAt,
                totalModules: state.totalGates,
                watchedModules: state.clearedGates,
                completionPercent: state.completionPercent,
                isComplete: state.isComplete,
            };
        }));

        const totalModules = progress.reduce((sum, c) => sum + c.totalModules, 0);
        const watchedModules = progress.reduce((sum, c) => sum + c.watchedModules, 0);

        return res.json({
            progress,
            overall: {
                totalModules,
                watchedModules,
                overallPercent: totalModules > 0 ? Math.round((watchedModules / totalModules) * 100) : 0,
                activeCourses: progress.filter((c) => c.status === 'ACTIVE').length,
            },
        });
    } catch (error) {
        console.error('Get user progress error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

/** POST /api/progress/generate-certificate */
export const manualGenerateCertificate = async (req: AuthRequest, res: Response) => {
    const { courseId } = req.body;
    const actor = req.user;

    if (!actor) return res.status(401).json({ message: 'Unauthorized' });
    if (!courseId) return res.status(400).json({ message: 'Course ID is required' });

    try {
        if (!(await requireEnrollment(actor.id, courseId))) {
            return res.status(403).json({ message: 'You are not enrolled in this course.' });
        }

        const cert = await checkAndGenerateCertificate(actor.id, courseId);
        if (!cert) return res.status(404).json({ message: 'Certificate was not found after generation. Refresh and try again.' });

        return res.json({ message: 'Certificate ready.', certificate: cert });
    } catch (error: any) {
        if (error?.message?.startsWith('Requirements not met:')) {
            return res.status(400).json({ message: error.message });
        }
        console.error('Manual certificate generation error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * Issues a certificate when every gate for the course has been cleared.
 *
 * Idempotent per training cycle: calling it repeatedly returns the existing
 * certificate rather than appending duplicate audit rows.
 */
export const checkAndGenerateCertificate = async (userId: string, courseId: string) => {
    const state = await courseCompletionState(userId, courseId);

    if (state.totalGates === 0) return null;

    if (!state.isComplete) {
        const outstanding = state.modules.filter((m) => m.gated && !m.complete).map((m) => m.title);
        if (state.employerGates?.applies && !state.employerGates.planAcknowledged) {
            outstanding.push('sign-off on your employer’s current written plan');
        }
        if (state.employerGates?.applies && !state.employerGates.hazardsAcknowledged) {
            outstanding.push(state.employerGates.siteAssigned
                ? 'sign-off on the hazards at your site'
                : 'a site assignment, so your employer’s hazard assessment applies to you');
        }
        if (state.employerGates?.applies && !state.employerGates.interactionSatisfied) {
            outstanding.push('the question-and-answer step with your employer’s contact');
        }
        throw new Error(`Requirements not met: ${state.clearedGates}/${state.totalGates} sections complete. Outstanding: ${outstanding.join(', ')}`);
    }

    const [course] = await db.select().from(courses).where(eq(courses.id, courseId)).limit(1);
    if (!course) throw new Error('Course not found');

    const cycleKey = currentCycleKey(course.requiresAnnualRetraining);

    const [existing] = await db.select().from(certificates)
        .where(and(
            eq(certificates.userId, userId),
            eq(certificates.courseId, courseId),
            eq(certificates.cycleKey, cycleKey),
        )).limit(1);

    if (existing) return existing;

    return generateCertificateLogic(userId, courseId, cycleKey);
};

/**
 * Identifies the annual training cycle a completion belongs to, so recertifying
 * next year issues a new certificate instead of overwriting this year's.
 */
export const currentCycleKey = (requiresAnnualRetraining: boolean) =>
    requiresAnnualRetraining ? String(new Date().getFullYear()) : 'initial';
