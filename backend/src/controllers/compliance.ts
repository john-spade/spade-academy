import { db } from '../db/index.js';
import {
    companyQuestions, courses, trainingRecords, users, organizations,
    organizationCourseConfig, interactionOffers, planAcknowledgements,
    planDocumentVersions, planDocuments, notifications, questionResponses,
} from '../db/schema.js';
import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import type { Response } from 'express';
import { type AuthRequest, tenantScope } from '../middleware/auth.js';
import { sendMail, questionRoutedEmail, questionAnsweredEmail } from '../services/mailer.js';
import { recordAudit } from '../services/audit.js';
import { resolveResponder } from './qaContact.js';

/** Learner-selectable question categories. Optional by design. */
const CATEGORIES = ['TRAINING_CONTENT', 'WVPP_PROCEDURES', 'REPORTING', 'EMERGENCY_RESPONSE', 'OTHER'];
import { FRONTEND_URL } from '../config.js';

/**
 * Course compliance context for the learner: the mandated disclosure fields,
 * the employer's own contact details where supplied, and this learner's Q&A.
 *
 * Employer-supplied configuration overrides the course defaults, so two
 * organizations taking the same core course see their own reporting contacts
 * and evacuation routes rather than a shared placeholder.
 */
export const getCourseCompliance = async (req: AuthRequest, res: Response) => {
    const courseId = req.params.courseId as string;
    const actor = req.user;
    if (!actor) return res.status(401).json({ message: 'Unauthorized' });

    try {
        const [course] = await db.select({
            id: courses.id, title: courses.title,
            requiresAnnualRetraining: courses.requiresAnnualRetraining,
            renewalMonths: courses.renewalMonths, planVersion: courses.planVersion,
            trainingSummary: courses.trainingSummary,
            trainingFacilitatorName: courses.trainingFacilitatorName,
            trainingFacilitatorQualifications: courses.trainingFacilitatorQualifications,
            companyContactName: courses.companyContactName,
            companyContactTitle: courses.companyContactTitle,
            companyContactMethod: courses.companyContactMethod,
            requiresPlanAcknowledgement: courses.requiresPlanAcknowledgement,
        }).from(courses).where(eq(courses.id, courseId)).limit(1);
        if (!course) return res.status(404).json({ message: 'Course not found' });

        let employerConfig = null;
        if (actor.organizationId) {
            const [config] = await db.select().from(organizationCourseConfig)
                .where(and(
                    eq(organizationCourseConfig.organizationId, actor.organizationId),
                    eq(organizationCourseConfig.courseId, courseId),
                )).limit(1);
            employerConfig = config ?? null;
        }

        // The learner always sees their own questions. An employer-side
        // responder sees their organization's; a Verge admin sees all.
        const canSeeOthers = actor.role === 'ADMIN'
            || (actor.memberRole && ['OWNER', 'ADMIN', 'MANAGER', 'KNOWLEDGEABLE_CONTACT'].includes(actor.memberRole));

        const where = !canSeeOthers
            ? and(eq(companyQuestions.courseId, courseId), eq(companyQuestions.userId, actor.id))
            : actor.role === 'ADMIN' && !actor.organizationId
                ? eq(companyQuestions.courseId, courseId)
                : and(eq(companyQuestions.courseId, courseId), eq(companyQuestions.organizationId, actor.organizationId!));

        const questions = await db.select({
            id: companyQuestions.id, question: companyQuestions.question, status: companyQuestions.status,
            response: companyQuestions.response, askedAt: companyQuestions.askedAt,
            respondedAt: companyQuestions.respondedAt, learnerName: users.fullName,
        }).from(companyQuestions)
            .innerJoin(users, eq(companyQuestions.userId, users.id))
            .where(where)
            .orderBy(desc(companyQuestions.askedAt));

        res.json({
            course: {
                ...course,
                // Employer values win where present.
                companyContactName: employerConfig?.companyContactName || course.companyContactName,
                companyContactTitle: employerConfig?.companyContactTitle || course.companyContactTitle,
                companyContactMethod: employerConfig?.companyContactMethod || course.companyContactMethod,
            },
            employerPlan: employerConfig ? {
                evacuationRoutes: employerConfig.evacuationRoutes,
                reportingProcedure: employerConfig.reportingProcedure,
                emergencyNumbers: employerConfig.emergencyNumbers,
                siteNotes: employerConfig.siteNotes,
            } : null,
            questions,
            canRespond: Boolean(canSeeOthers),
        });
    } catch (error) {
        console.error('Course compliance error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * SB 553 treats the *opportunity* to ask as the interactive element, so the
 * player records that the route was presented even when nothing is asked.
 */
export const recordInteractionOffer = async (req: AuthRequest, res: Response) => {
    const courseId = req.params.courseId as string;
    const actor = req.user;
    if (!actor) return res.status(401).json({ message: 'Unauthorized' });

    try {
        // attested=true is the learner stating they have no questions while the
        // contact's availability was displayed. Without it this row is only an
        // impression, which is not evidence of an interactive opportunity.
        const attested = req.body?.attestedNoQuestions === true;

        await db.insert(interactionOffers).values({
            userId: actor.id,
            courseId,
            moduleId: typeof req.body?.moduleId === 'string' ? req.body.moduleId : null,
            attestedNoQuestions: attested,
            contactShown: typeof req.body?.contactShown === 'string' ? req.body.contactShown : null,
        });
        res.status(201).json({ recorded: true, attested });
    } catch (error) {
        console.error('Interaction offer error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/** Routes a learner question to their employer's knowledgeable contact. */
/**
 * The employer's plan as it stands right now.
 *
 * Captured onto a question at ask time so the exchange can be read back
 * against the document that was actually in force — a revision six months
 * later must not silently re-point old evidence.
 */
const currentPlanVersion = async (organizationId: string | null) => {
    if (!organizationId) return null;
    const [row] = await db.select({
        id: planDocumentVersions.id,
        versionNumber: planDocumentVersions.versionNumber,
        versionLabel: planDocumentVersions.versionLabel,
    }).from(planDocuments)
        .innerJoin(planDocumentVersions, eq(planDocuments.currentVersionId, planDocumentVersions.id))
        .where(and(eq(planDocuments.organizationId, organizationId), eq(planDocuments.kind, 'WVPP')))
        .limit(1);
    return row ?? null;
};

export const askCompanyQuestion = async (req: AuthRequest, res: Response) => {
    const courseId = req.params.courseId as string;
    const actor = req.user;
    const question = typeof req.body.question === 'string' ? req.body.question.trim() : '';

    if (!actor) return res.status(401).json({ message: 'Unauthorized' });
    if (!question) return res.status(400).json({ message: 'Type your question before sending it.' });
    if (question.length > 4000) return res.status(400).json({ message: 'Keep your question under 4000 characters.' });

    try {
        // Route to the employer's designated contact. Captured on the row so the
        // record still names who was responsible after the appointment changes.
        // Always resolved, never short-circuited on the absence of an
        // employer: a personal learner is routed to Spade Security as the
        // training provider rather than to nobody.
        const designated = await resolveResponder(actor.organizationId);

        const [courseRow] = await db.select({
            title: courses.title,
            qaPolicy: courses.qaPolicy,
            targetHours: courses.qaResponseTargetHours,
            blocks: courses.qaBlocksCompletion,
        }).from(courses).where(eq(courses.id, courseId)).limit(1);

        const plan = await currentPlanVersion(actor.organizationId);

        // Verge's own service target, not a statutory deadline — SB 553 sets
        // no response time for plan questions. Stored on the row so changing
        // the course target later cannot make past questions retrospectively
        // overdue.
        const targetHours = courseRow?.targetHours ?? 24;
        const dueAt = new Date(Date.now() + targetHours * 3600 * 1000);

        const [created] = await db.insert(companyQuestions).values({
            courseId,
            userId: actor.id,
            organizationId: actor.organizationId,
            question,
            category: CATEGORIES.includes(req.body?.category) ? req.body.category : null,
            routedToContactId: designated?.id ?? null,
            routedToName: designated?.fullName ?? null,
            planDocumentVersionId: plan?.id ?? null,
            planVersionLabel: plan?.versionLabel ?? (plan ? `v${plan.versionNumber}` : null),
            dueAt,
        }).returning();

        {
            const courseTitle = courseRow?.title ?? 'your training';

            // The designated contact first. Owners are copied only when no
            // contact has been designated, so a real appointment is not drowned
            // out by everyone receiving everything.
            const recipients = designated
                ? [{ email: designated.email, fullName: designated.fullName }]
                : actor.organizationId
                    ? (await db.select({ email: users.email, fullName: users.fullName })
                        .from(users)
                        .where(and(
                            eq(users.organizationId, actor.organizationId),
                            inArray(users.memberRole, ['KNOWLEDGEABLE_CONTACT', 'OWNER']),
                            eq(users.isActive, true),
                        )))
                    // A personal learner with no platform contact configured
                    // has nowhere to route to. The question is still recorded;
                    // the gap is Verge's to fix, not the learner's.
                    : [];

            await Promise.all(recipients.filter((c) => c.email).map((contact) => {
                const message = questionRoutedEmail({
                    contactName: contact.fullName,
                    learnerName: actor.fullName,
                    courseTitle,
                    question,
                    url: designated?.scope === 'PLATFORM'
                        ? `${FRONTEND_URL}/plan-questions`
                        : `${FRONTEND_URL}/employer/questions`,
                });
                return sendMail({ ...message, to: contact.email! });
            }));

            // Email is not reliable enough to be the only channel, and the
            // designated contact may live in the product all day. Only for
            // contacts who actually hold an account here.
            if (designated?.userId) {
                await db.insert(notifications).values({
                    userId: designated.userId,
                    title: 'An employee asked about your plan',
                    message: `${actor.fullName} asked a question during ${courseTitle}. A reply is expected within ${targetHours} hours.`,
                });
            }
        }

        // Under PLAN_CONTACT the certificate waits on this answer, and the
        // learner is told so rather than discovering it at the last gate.
        const holdsCompletion = courseRow?.qaPolicy === 'PLAN_CONTACT' && courseRow?.blocks === true;

        res.status(201).json({
            ...created,
            holdsCompletion,
            routedTo: designated?.fullName ?? null,
            // EMPLOYER means their own designated person; PLATFORM means Spade
            // Security answering as the training provider, which can speak to
            // the course and the law but not to a particular employer's plan.
            routedScope: designated?.scope ?? null,
            dueAt,
        });
    } catch (error) {
        console.error('Ask company question error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/** Answering is limited to the asking employee's own organization. */
export const answerCompanyQuestion = async (req: AuthRequest, res: Response) => {
    const questionId = req.params.questionId as string;
    const actor = req.user;
    const response = typeof req.body.response === 'string' ? req.body.response.trim() : '';

    if (!actor) return res.status(401).json({ message: 'Unauthorized' });
    if (!response) return res.status(400).json({ message: 'Write a response before sending it.' });

    try {
        const [question] = await db.select().from(companyQuestions).where(eq(companyQuestions.id, questionId)).limit(1);
        if (!question) return res.status(404).json({ message: 'Question not found' });

        const isPlatformAdmin = actor.role === 'ADMIN' && !actor.organizationId;
        const sameOrg = Boolean(actor.organizationId) && question.organizationId === actor.organizationId;
        const canRespond = actor.memberRole
            && ['OWNER', 'ADMIN', 'MANAGER', 'KNOWLEDGEABLE_CONTACT'].includes(actor.memberRole);

        if (!isPlatformAdmin && !(sameOrg && canRespond)) {
            return res.status(403).json({ message: 'You can only answer questions from your own organization.' });
        }

        const now = new Date();

        // Job title matters in the record: the statute asks for a person
        // knowledgeable about the plan, and "HR Manager" is what makes the
        // answer defensible later.
        const [responderProfile] = await db.select({ jobTitle: users.jobTitle })
            .from(users).where(eq(users.id, actor.id)).limit(1);

        const updated = await db.transaction(async (tx) => {
            // Append, never overwrite. A correction or a follow-up is another
            // row, so the employer can show exactly what was said and when.
            await tx.insert(questionResponses).values({
                questionId,
                responderUserId: actor.id,
                responderName: actor.fullName,
                responderJobTitle: responderProfile?.jobTitle ?? null,
                body: response,
            });

            // The columns on the question itself hold the *first* answer and
            // are never rewritten — that timestamp is what response time and
            // the completion gate are measured against.
            const firstAnswer = !question.firstRespondedAt;
            const [row] = await tx.update(companyQuestions).set({
                status: 'ANSWERED',
                ...(firstAnswer
                    ? {
                        response,
                        respondedByUserId: actor.id,
                        respondedAt: now,
                        firstRespondedAt: now,
                    }
                    : {}),
            }).where(eq(companyQuestions.id, questionId)).returning();

            return row;
        });

        await recordAudit(req, {
            action: question.firstRespondedAt ? 'qa.question.followup' : 'qa.question.answered',
            entityType: 'company_question',
            entityId: questionId,
            detail: { responder: actor.fullName, planVersion: question.planVersionLabel },
        });

        // Close the loop. Without this the learner has no way to know their
        // question was answered, and the interactive opportunity is only
        // half-delivered.
        const [learner] = await db.select({ email: users.email, fullName: users.fullName })
            .from(users).where(eq(users.id, question.userId)).limit(1);
        const [course] = await db.select({ title: courses.title })
            .from(courses).where(eq(courses.id, question.courseId)).limit(1);

        await db.insert(notifications).values({
            userId: question.userId,
            title: 'Your question was answered',
            message: `${actor.fullName} answered your question about ${course?.title ?? 'your training'}.`,
        });

        if (learner?.email) {
            const message = questionAnsweredEmail({
                learnerName: learner.fullName,
                courseTitle: course?.title ?? 'your training',
                question: question.question,
                answer: response,
                responderName: actor.fullName,
                url: `${FRONTEND_URL}/training/${question.courseId}`,
            });
            await sendMail({ ...message, to: learner.email });
        }

        await recordAudit(req, {
            action: 'question.answered',
            entityType: 'company_question',
            entityId: questionId,
            organizationId: question.organizationId,
        });

        res.json(updated);
    } catch (error) {
        console.error('Answer company question error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * Training records, scoped to the caller's tenant.
 *
 * A learner sees their own. An employer administrator sees their
 * organization's. A Verge platform admin must name an organization explicitly
 * rather than receiving every customer's records by default.
 */
export const getTrainingRecords = async (req: AuthRequest, res: Response) => {
    const actor = req.user;
    if (!actor) return res.status(401).json({ message: 'Unauthorized' });

    try {
        const canSeeOrg = actor.memberRole && ['OWNER', 'ADMIN', 'MANAGER'].includes(actor.memberRole);
        const { organizationId, isPlatformAdmin } = tenantScope(req);

        let where;
        if (isPlatformAdmin && !actor.organizationId) {
            if (!organizationId) {
                return res.status(400).json({
                    message: 'Name an organization to review. Records are not returned across all customers at once.',
                });
            }
            where = eq(trainingRecords.organizationId, organizationId);
        } else if (canSeeOrg && actor.organizationId) {
            where = eq(trainingRecords.organizationId, actor.organizationId);
        } else {
            where = eq(trainingRecords.userId, actor.id);
        }

        const records = await db.select({
            id: trainingRecords.id,
            userId: trainingRecords.userId,
            courseId: trainingRecords.courseId,
            courseTitle: trainingRecords.courseTitle,
            planVersion: trainingRecords.planVersion,
            cycleKey: trainingRecords.cycleKey,
            completedAt: trainingRecords.completedAt,
            expiresAt: trainingRecords.expiresAt,
            retainUntil: trainingRecords.retainUntil,
            contentSnapshot: trainingRecords.contentSnapshot,
            attendeeName: users.fullName,
            attendeeJobTitle: users.jobTitle,
        }).from(trainingRecords)
            .innerJoin(users, eq(trainingRecords.userId, users.id))
            .where(where)
            .orderBy(desc(trainingRecords.completedAt));

        res.json(records);
    } catch (error) {
        console.error('Training records error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

const csvCell = (value: unknown): string => {
    if (value === null || value === undefined) return '';
    const text = String(value);
    // Neutralize spreadsheet formula injection from user-supplied names.
    const guarded = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return `"${guarded.replace(/"/g, '""')}"`;
};

/**
 * Audit-ready export carrying the four data points Cal/OSHA requires:
 * when the training happened, what it covered, who delivered it and with what
 * qualifications, and who attended with their job title.
 */
export const exportTrainingRecords = async (req: AuthRequest, res: Response) => {
    const actor = req.user;
    if (!actor) return res.status(401).json({ message: 'Unauthorized' });

    try {
        const { organizationId, isPlatformAdmin } = tenantScope(req);
        const scopeOrgId = isPlatformAdmin && !actor.organizationId ? organizationId : actor.organizationId;

        if (!scopeOrgId) {
            return res.status(400).json({ message: 'An organization is required to export records.' });
        }
        const canExport = actor.role === 'ADMIN'
            || (actor.memberRole && ['OWNER', 'ADMIN', 'MANAGER'].includes(actor.memberRole));
        if (!canExport) return res.status(403).json({ message: 'Your role does not allow exporting records.' });

        const [org] = await db.select({ name: organizations.name }).from(organizations)
            .where(eq(organizations.id, scopeOrgId)).limit(1);

        const rows = await db.select({
            record: trainingRecords,
            attendeeName: users.fullName,
            attendeeJobTitle: users.jobTitle,
            attendeeEmail: users.email,
        }).from(trainingRecords)
            .innerJoin(users, eq(trainingRecords.userId, users.id))
            .where(eq(trainingRecords.organizationId, scopeOrgId))
            .orderBy(desc(trainingRecords.completedAt));

        const header = [
            'Attendee name', 'Job title', 'Email', 'Course', 'Plan version', 'Training cycle',
            'Completed (ISO)', 'Expires (ISO)', 'Retain until (ISO)',
            'Trainer name', 'Trainer qualifications', 'Training summary',
            'Modules covered', 'Certificate code', 'Plan version acknowledged',
        ];

        const lines = [header.map(csvCell).join(',')];
        for (const { record, attendeeName, attendeeJobTitle, attendeeEmail } of rows) {
            const snapshot = (record.contentSnapshot ?? {}) as Record<string, any>;
            const moduleTitles = Array.isArray(snapshot.modules)
                ? snapshot.modules.map((m: any) => m.title).join(' | ')
                : '';
            lines.push([
                attendeeName,
                attendeeJobTitle ?? '',
                attendeeEmail ?? '',
                record.courseTitle,
                record.planVersion ?? '',
                record.cycleKey,
                record.completedAt?.toISOString() ?? '',
                record.expiresAt?.toISOString() ?? '',
                record.retainUntil?.toISOString() ?? '',
                snapshot.trainingFacilitator?.name ?? '',
                snapshot.trainingFacilitator?.qualifications ?? '',
                snapshot.trainingSummary ?? '',
                moduleTitles,
                snapshot.certificateCode ?? '',
                snapshot.planAcknowledgement?.versionLabel ?? '',
            ].map(csvCell).join(','));
        }

        await recordAudit(req, {
            action: 'records.exported',
            entityType: 'organization',
            entityId: scopeOrgId,
            organizationId: scopeOrgId,
            detail: { rowCount: rows.length },
        });

        const stamp = new Date().toISOString().slice(0, 10);
        const safeName = (org?.name ?? 'organization').replace(/[^a-z0-9]+/gi, '-').toLowerCase();
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="verge-training-records-${safeName}-${stamp}.csv"`);
        // BOM so Excel reads UTF-8 names correctly.
        res.send('﻿' + lines.join('\r\n'));
    } catch (error) {
        console.error('Export training records error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * Compliance Health Score for the employer dashboard.
 *
 * Deliberately explains itself: each factor returns its own contribution so
 * the dashboard can show why the number is what it is, rather than an opaque
 * grade the customer cannot act on.
 */
export const complianceHealth = async (req: AuthRequest, res: Response) => {
    const actor = req.user;
    if (!actor?.organizationId) return res.status(404).json({ message: 'No organization for this account' });

    try {
        const orgId = actor.organizationId;

        const members = await db.select({ id: users.id }).from(users)
            .where(and(eq(users.organizationId, orgId), eq(users.isActive, true)));
        const memberIds = members.map((m) => m.id);

        const records = memberIds.length
            ? await db.select({ userId: trainingRecords.userId, expiresAt: trainingRecords.expiresAt })
                .from(trainingRecords).where(eq(trainingRecords.organizationId, orgId))
            : [];

        const planDocs = await db.select({ id: planDocuments.id, currentVersionId: planDocuments.currentVersionId })
            .from(planDocuments)
            .where(and(eq(planDocuments.organizationId, orgId), eq(planDocuments.kind, 'WVPP')));

        const currentVersionIds = planDocs.map((d) => d.currentVersionId).filter(Boolean) as string[];
        const acknowledgements = currentVersionIds.length
            ? await db.select({ userId: planAcknowledgements.userId }).from(planAcknowledgements)
                .where(and(
                    eq(planAcknowledgements.organizationId, orgId),
                    inArray(planAcknowledgements.planDocumentVersionId, currentVersionIds),
                ))
            : [];

        const openQuestions = await db.select({ id: companyQuestions.id }).from(companyQuestions)
            .where(and(eq(companyQuestions.organizationId, orgId), eq(companyQuestions.status, 'OPEN')));

        const [config] = await db.select({ id: organizationCourseConfig.id })
            .from(organizationCourseConfig)
            .where(eq(organizationCourseConfig.organizationId, orgId)).limit(1);

        const headcount = Math.max(memberIds.length, 1);
        const trained = new Set(records.map((r) => r.userId)).size;
        const acknowledged = new Set(acknowledgements.map((a) => a.userId)).size;
        const now = new Date();
        const expiringSoon = records.filter((r) => r.expiresAt && r.expiresAt > now
            && r.expiresAt.getTime() - now.getTime() < 60 * 24 * 3600 * 1000).length;
        const expired = records.filter((r) => r.expiresAt && r.expiresAt <= now).length;

        const factors = [
            { key: 'training_completion', label: 'Employees with a completed training record', weight: 40, ratio: trained / headcount },
            { key: 'plan_acknowledgement', label: 'Employees who signed off on the current written plan', weight: 30, ratio: currentVersionIds.length ? acknowledged / headcount : 0 },
            { key: 'plan_uploaded', label: 'A current Workplace Violence Prevention Plan is on file', weight: 15, ratio: currentVersionIds.length ? 1 : 0 },
            { key: 'site_details', label: 'Site-specific reporting and evacuation details supplied', weight: 10, ratio: config ? 1 : 0 },
            { key: 'open_questions', label: 'Employee questions answered', weight: 5, ratio: openQuestions.length === 0 ? 1 : 0 },
        ].map((factor) => ({
            ...factor,
            ratio: Math.min(1, Math.max(0, factor.ratio)),
            points: Math.round(factor.weight * Math.min(1, Math.max(0, factor.ratio))),
        }));

        const score = factors.reduce((total, factor) => total + factor.points, 0);

        // Signals that a physical-security consultation is genuinely warranted,
        // rather than a banner shown to everyone.
        const consultationSignals: string[] = [];
        if (expired > 0) consultationSignals.push(`${expired} training record${expired === 1 ? '' : 's'} already expired`);
        if (!currentVersionIds.length) consultationSignals.push('No written plan on file');
        if (!config) consultationSignals.push('No site-specific evacuation or reporting details recorded');
        if (headcount >= 50) consultationSignals.push(`${headcount} active employees across your locations`);

        res.json({
            score,
            band: score >= 85 ? 'good' : score >= 60 ? 'attention' : 'critical',
            headcount: memberIds.length,
            trained,
            acknowledged,
            expiringSoon,
            expired,
            openQuestions: openQuestions.length,
            factors,
            consultationSignals,
        });
    } catch (error) {
        console.error('Compliance health error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/** Questions still awaiting the employer's designated responder. */
export const openQuestionQueue = async (req: AuthRequest, res: Response) => {
    const actor = req.user;
    if (!actor?.organizationId) return res.status(404).json({ message: 'No organization for this account' });

    try {
        const rows = await db.select({
            id: companyQuestions.id,
            question: companyQuestions.question,
            status: companyQuestions.status,
            response: companyQuestions.response,
            category: companyQuestions.category,
            askedAt: companyQuestions.askedAt,
            respondedAt: companyQuestions.respondedAt,
            firstRespondedAt: companyQuestions.firstRespondedAt,
            dueAt: companyQuestions.dueAt,
            routedToName: companyQuestions.routedToName,
            planVersionLabel: companyQuestions.planVersionLabel,
            learnerName: users.fullName,
            learnerJobTitle: users.jobTitle,
            courseTitle: courses.title,
            courseId: courses.id,
            qaPolicy: courses.qaPolicy,
            blocksCompletion: courses.qaBlocksCompletion,
        }).from(companyQuestions)
            .innerJoin(users, eq(companyQuestions.userId, users.id))
            .innerJoin(courses, eq(companyQuestions.courseId, courses.id))
            .where(eq(companyQuestions.organizationId, actor.organizationId))
            .orderBy(desc(companyQuestions.askedAt));

        // Every answer ever given, so the employer can show the full exchange
        // rather than only the first reply.
        const ids = rows.map((row) => row.id);
        const history = ids.length
            ? await db.select({
                questionId: questionResponses.questionId,
                responderName: questionResponses.responderName,
                responderJobTitle: questionResponses.responderJobTitle,
                body: questionResponses.body,
                createdAt: questionResponses.createdAt,
            }).from(questionResponses)
                .where(inArray(questionResponses.questionId, ids))
                .orderBy(questionResponses.createdAt)
            : [];

        const byQuestion = new Map<string, typeof history>();
        for (const row of history) {
            const list = byQuestion.get(row.questionId) ?? [];
            list.push(row);
            byQuestion.set(row.questionId, list);
        }

        const now = Date.now();
        const questions = rows.map((row) => {
            const waiting = row.status === 'OPEN' || row.status === 'IN_PROGRESS';
            return {
                ...row,
                responses: byQuestion.get(row.id) ?? [],
                // Against Verge's service target, not a statutory deadline —
                // SB 553 sets no response time for plan questions.
                isOverdue: waiting && Boolean(row.dueAt) && row.dueAt!.getTime() < now,
                // Only a PLAN_CONTACT course holds a certificate on an answer.
                holdingCompletion: waiting && row.qaPolicy === 'PLAN_CONTACT' && row.blocksCompletion,
                hoursToRespond: row.firstRespondedAt
                    ? Math.round(((row.firstRespondedAt.getTime() - row.askedAt.getTime()) / 3600000) * 10) / 10
                    : null,
            };
        });

        const answered = questions.filter((q) => q.hoursToRespond !== null);
        const averageHours = answered.length
            ? Math.round((answered.reduce((sum, q) => sum + (q.hoursToRespond ?? 0), 0) / answered.length) * 10) / 10
            : null;

        res.json({
            questions,
            // What the employer is actually accountable for, at a glance.
            metrics: {
                open: questions.filter((q) => q.status === 'OPEN' || q.status === 'IN_PROGRESS').length,
                overdue: questions.filter((q) => q.isOverdue).length,
                holdingCompletion: questions.filter((q) => q.holdingCompletion).length,
                answered: answered.length,
                averageResponseHours: averageHours,
            },
            openCount: questions.filter((row) => row.status === 'OPEN').length,
        });
    } catch (error) {
        console.error('Question queue error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};
