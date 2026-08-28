import crypto from 'crypto';
import { db } from '../db/index.js';
import {
    planDocuments, planDocumentVersions, planAcknowledgements,
    organizationCourseConfig, users, courses,
} from '../db/schema.js';
import { and, desc, eq, inArray } from 'drizzle-orm';
import type { Response } from 'express';
import { type AuthRequest } from '../middleware/auth.js';
import { recordAudit, clientIp } from '../services/audit.js';

// Cal/OSHA keeps written plans for five years and training records for one.
const PLAN_RETENTION_YEARS = 5;

const retainUntil = (from: Date) =>
    new Date(from.getFullYear() + PLAN_RETENTION_YEARS, from.getMonth(), from.getDate());

const canManagePlans = (req: AuthRequest) =>
    Boolean(req.user?.memberRole && ['OWNER', 'ADMIN'].includes(req.user.memberRole));

/** Every plan document for the caller's organization, with version history. */
export const listPlanDocuments = async (req: AuthRequest, res: Response) => {
    const orgId = req.user?.organizationId;
    if (!orgId) return res.status(404).json({ message: 'No organization for this account' });

    try {
        const documents = await db.select().from(planDocuments)
            .where(eq(planDocuments.organizationId, orgId))
            .orderBy(desc(planDocuments.createdAt));

        const documentIds = documents.map((doc) => doc.id);
        const versions = documentIds.length
            ? await db.select({
                id: planDocumentVersions.id,
                planDocumentId: planDocumentVersions.planDocumentId,
                versionNumber: planDocumentVersions.versionNumber,
                versionLabel: planDocumentVersions.versionLabel,
                fileUrl: planDocumentVersions.fileUrl,
                fileName: planDocumentVersions.fileName,
                createdAt: planDocumentVersions.createdAt,
                retainUntil: planDocumentVersions.retainUntil,
                uploadedBy: users.fullName,
            }).from(planDocumentVersions)
                .leftJoin(users, eq(planDocumentVersions.uploadedByUserId, users.id))
                .where(inArray(planDocumentVersions.planDocumentId, documentIds))
                .orderBy(desc(planDocumentVersions.versionNumber))
            : [];

        // How many people have signed off on each current version.
        const currentIds = documents.map((d) => d.currentVersionId).filter(Boolean) as string[];
        const ackRows = currentIds.length
            ? await db.select({ versionId: planAcknowledgements.planDocumentVersionId })
                .from(planAcknowledgements)
                .where(inArray(planAcknowledgements.planDocumentVersionId, currentIds))
            : [];
        const ackCounts = ackRows.reduce<Record<string, number>>((acc, row) => {
            acc[row.versionId] = (acc[row.versionId] ?? 0) + 1;
            return acc;
        }, {});

        res.json({
            documents: documents.map((doc) => ({
                ...doc,
                versions: versions.filter((v) => v.planDocumentId === doc.id),
                acknowledgementCount: doc.currentVersionId ? (ackCounts[doc.currentVersionId] ?? 0) : 0,
            })),
        });
    } catch (error) {
        console.error('List plan documents error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * Publishes a new version of the employer's written plan.
 *
 * Existing versions are never rewritten. An auditor asking what an employee
 * reviewed in January still gets January's text after a June revision, because
 * acknowledgements point at a specific immutable version.
 */
export const publishPlanVersion = async (req: AuthRequest, res: Response) => {
    const orgId = req.user?.organizationId;
    if (!orgId) return res.status(404).json({ message: 'No organization for this account' });
    if (!canManagePlans(req)) {
        return res.status(403).json({ message: 'Only owners and admins can publish a plan version.' });
    }

    const { documentId, kind, title, versionLabel, fileUrl, fileName, fileSize, contentText } = req.body || {};

    if (!fileUrl && !contentText) {
        return res.status(400).json({ message: 'Attach a plan file or paste the plan text.' });
    }

    try {
        const result = await db.transaction(async (tx) => {
            let document;

            if (documentId) {
                const [existing] = await tx.select().from(planDocuments)
                    .where(and(eq(planDocuments.id, documentId), eq(planDocuments.organizationId, orgId)))
                    .limit(1);
                if (!existing) throw new Error('DOCUMENT_NOT_FOUND');
                document = existing;
            } else {
                const [created] = await tx.insert(planDocuments).values({
                    organizationId: orgId,
                    kind: kind || 'WVPP',
                    title: title || 'Workplace Violence Prevention Plan',
                }).returning();
                document = created;
            }

            const [latest] = await tx.select({ versionNumber: planDocumentVersions.versionNumber })
                .from(planDocumentVersions)
                .where(eq(planDocumentVersions.planDocumentId, document.id))
                .orderBy(desc(planDocumentVersions.versionNumber))
                .limit(1);

            const nextNumber = (latest?.versionNumber ?? 0) + 1;
            const createdAt = new Date();

            const [version] = await tx.insert(planDocumentVersions).values({
                planDocumentId: document.id,
                versionNumber: nextNumber,
                versionLabel: versionLabel || `v${nextNumber}`,
                fileUrl: fileUrl || null,
                fileName: fileName || null,
                fileSize: Number(fileSize) || null,
                contentText: contentText || null,
                checksum: contentText
                    ? crypto.createHash('sha256').update(contentText).digest('hex')
                    : null,
                uploadedByUserId: req.user!.id,
                retainUntil: retainUntil(createdAt),
            }).returning();

            await tx.update(planDocuments)
                .set({ currentVersionId: version.id, ...(title ? { title } : {}) })
                .where(eq(planDocuments.id, document.id));

            return { document, version };
        });

        await recordAudit(req, {
            action: 'plan.version_published',
            entityType: 'plan_document_version',
            entityId: result.version.id,
            detail: { versionNumber: result.version.versionNumber, documentId: result.document.id },
        });

        res.status(201).json({
            message: `Version ${result.version.versionLabel} published. Employees will be asked to review it before training.`,
            document: result.document,
            version: result.version,
        });
    } catch (error) {
        if (error instanceof Error && error.message === 'DOCUMENT_NOT_FOUND') {
            return res.status(404).json({ message: 'Plan document not found' });
        }
        console.error('Publish plan version error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * What the signed-in employee must review before a course unlocks, and whether
 * they already have.
 */
export const myPlanRequirement = async (req: AuthRequest, res: Response) => {
    const actor = req.user;
    if (!actor) return res.status(401).json({ message: 'Unauthorized' });

    const courseId = req.query.courseId as string | undefined;

    try {
        if (!actor.organizationId) {
            // Personal learners have no employer plan to sign off on.
            return res.json({ required: false, reason: 'PERSONAL_ACCOUNT', documents: [] });
        }

        if (courseId) {
            const [course] = await db.select({ requiresPlanAcknowledgement: courses.requiresPlanAcknowledgement })
                .from(courses).where(eq(courses.id, courseId)).limit(1);
            if (course && !course.requiresPlanAcknowledgement) {
                return res.json({ required: false, reason: 'COURSE_DOES_NOT_REQUIRE_PLAN', documents: [] });
            }
        }

        const documents = await db.select({
            documentId: planDocuments.id,
            title: planDocuments.title,
            kind: planDocuments.kind,
            versionId: planDocumentVersions.id,
            versionNumber: planDocumentVersions.versionNumber,
            versionLabel: planDocumentVersions.versionLabel,
            fileUrl: planDocumentVersions.fileUrl,
            fileName: planDocumentVersions.fileName,
            contentText: planDocumentVersions.contentText,
            publishedAt: planDocumentVersions.createdAt,
        }).from(planDocuments)
            .innerJoin(planDocumentVersions, eq(planDocuments.currentVersionId, planDocumentVersions.id))
            .where(eq(planDocuments.organizationId, actor.organizationId));

        if (documents.length === 0) {
            return res.json({
                required: false,
                reason: 'NO_PLAN_PUBLISHED',
                message: 'Your employer has not published a written plan yet.',
                documents: [],
            });
        }

        const acknowledged = await db.select({ versionId: planAcknowledgements.planDocumentVersionId })
            .from(planAcknowledgements)
            .where(and(
                eq(planAcknowledgements.userId, actor.id),
                inArray(planAcknowledgements.planDocumentVersionId, documents.map((d) => d.versionId)),
            ));
        const acknowledgedIds = new Set(acknowledged.map((a) => a.versionId));

        const outstanding = documents.filter((doc) => !acknowledgedIds.has(doc.versionId));

        res.json({
            required: outstanding.length > 0,
            documents: documents.map((doc) => ({ ...doc, acknowledged: acknowledgedIds.has(doc.versionId) })),
            outstandingCount: outstanding.length,
        });
    } catch (error) {
        console.error('My plan requirement error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * Records the employee's sign-off on a specific plan version.
 *
 * Requires evidence the document was actually reviewed: the viewer reports
 * reaching the end and the time spent, and the employee types their own name.
 * A mistyped name is rejected rather than silently accepted, because this row
 * is the proof the employer will rely on.
 */
export const acknowledgePlanVersion = async (req: AuthRequest, res: Response) => {
    const actor = req.user;
    if (!actor) return res.status(401).json({ message: 'Unauthorized' });
    if (!actor.organizationId) {
        return res.status(400).json({ message: 'Only employees of an organization sign off on a plan.' });
    }

    const { versionId, scrolledToEnd, secondsOnDocument, typedFullName } = req.body || {};

    if (!scrolledToEnd) {
        return res.status(400).json({ message: 'Read to the end of the plan before signing off.' });
    }

    const seconds = Number(secondsOnDocument) || 0;
    if (seconds < 15) {
        return res.status(400).json({ message: 'Take a moment to read the plan before signing off.' });
    }

    const typed = String(typedFullName || '').trim();
    const normalize = (value: string) => value.toLowerCase().replace(/[^a-z]/g, '');
    if (normalize(typed) !== normalize(actor.fullName)) {
        return res.status(400).json({ message: `Type your name exactly as it appears on your account: ${actor.fullName}` });
    }

    try {
        const [version] = await db.select({
            id: planDocumentVersions.id,
            versionLabel: planDocumentVersions.versionLabel,
            organizationId: planDocuments.organizationId,
        }).from(planDocumentVersions)
            .innerJoin(planDocuments, eq(planDocumentVersions.planDocumentId, planDocuments.id))
            .where(eq(planDocumentVersions.id, String(versionId)))
            .limit(1);

        if (!version) return res.status(404).json({ message: 'Plan version not found' });
        if (version.organizationId !== actor.organizationId) {
            return res.status(403).json({ message: 'That plan belongs to another organization.' });
        }

        const [acknowledgement] = await db.insert(planAcknowledgements).values({
            userId: actor.id,
            planDocumentVersionId: version.id,
            organizationId: actor.organizationId,
            scrolledToEnd: true,
            secondsOnDocument: seconds,
            typedFullName: typed,
            ipAddress: clientIp(req),
            userAgent: String(req.headers['user-agent'] ?? '').slice(0, 500),
        }).onConflictDoNothing({
            target: [planAcknowledgements.userId, planAcknowledgements.planDocumentVersionId],
        }).returning();

        await recordAudit(req, {
            action: 'plan.acknowledged',
            entityType: 'plan_document_version',
            entityId: version.id,
            detail: { versionLabel: version.versionLabel },
        });

        res.status(201).json({
            message: `Signed off on ${version.versionLabel}. Your training is now unlocked.`,
            acknowledgement: acknowledgement ?? { alreadyRecorded: true },
        });
    } catch (error) {
        console.error('Acknowledge plan error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/** Who has and has not signed off on the current plan — the employer's view. */
export const acknowledgementReport = async (req: AuthRequest, res: Response) => {
    const orgId = req.user?.organizationId;
    if (!orgId) return res.status(404).json({ message: 'No organization for this account' });
    if (!req.user?.memberRole || !['OWNER', 'ADMIN', 'MANAGER'].includes(req.user.memberRole)) {
        return res.status(403).json({ message: 'Your role does not allow viewing sign-off status.' });
    }

    try {
        const [document] = await db.select({
            id: planDocuments.id,
            title: planDocuments.title,
            currentVersionId: planDocuments.currentVersionId,
            versionLabel: planDocumentVersions.versionLabel,
            publishedAt: planDocumentVersions.createdAt,
        }).from(planDocuments)
            .leftJoin(planDocumentVersions, eq(planDocuments.currentVersionId, planDocumentVersions.id))
            .where(and(eq(planDocuments.organizationId, orgId), eq(planDocuments.kind, 'WVPP')))
            .limit(1);

        const members = await db.select({
            userId: users.id, fullName: users.fullName, email: users.email, jobTitle: users.jobTitle,
        }).from(users).where(and(eq(users.organizationId, orgId), eq(users.isActive, true)));

        if (!document?.currentVersionId) {
            return res.json({
                document: null,
                message: 'Publish your written plan to start collecting sign-offs.',
                members: members.map((m) => ({ ...m, acknowledgedAt: null })),
            });
        }

        const acks = await db.select({
            userId: planAcknowledgements.userId,
            acknowledgedAt: planAcknowledgements.acknowledgedAt,
            secondsOnDocument: planAcknowledgements.secondsOnDocument,
        }).from(planAcknowledgements)
            .where(eq(planAcknowledgements.planDocumentVersionId, document.currentVersionId));

        const ackMap = new Map(acks.map((a) => [a.userId, a]));

        res.json({
            document,
            members: members.map((member) => ({
                ...member,
                acknowledgedAt: ackMap.get(member.userId)?.acknowledgedAt ?? null,
                secondsOnDocument: ackMap.get(member.userId)?.secondsOnDocument ?? null,
            })),
            signedCount: acks.length,
            outstandingCount: members.length - acks.length,
        });
    } catch (error) {
        console.error('Acknowledgement report error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/** Per-organization course customization — the "Part B" content injection. */
export const upsertCourseConfig = async (req: AuthRequest, res: Response) => {
    const orgId = req.user?.organizationId;
    if (!orgId) return res.status(404).json({ message: 'No organization for this account' });
    if (!canManagePlans(req)) {
        return res.status(403).json({ message: 'Only owners and admins can change site details.' });
    }

    const courseId = req.params.courseId as string;
    const {
        companyContactName, companyContactTitle, companyContactMethod,
        evacuationRoutes, reportingProcedure, emergencyNumbers, siteNotes,
    } = req.body || {};

    try {
        const [course] = await db.select({ id: courses.id }).from(courses).where(eq(courses.id, courseId)).limit(1);
        if (!course) return res.status(404).json({ message: 'Course not found' });

        const values = {
            organizationId: orgId,
            courseId,
            companyContactName: companyContactName ?? null,
            companyContactTitle: companyContactTitle ?? null,
            companyContactMethod: companyContactMethod ?? null,
            evacuationRoutes: evacuationRoutes ?? null,
            reportingProcedure: reportingProcedure ?? null,
            emergencyNumbers: emergencyNumbers ?? null,
            siteNotes: siteNotes ?? null,
            updatedByUserId: req.user!.id,
            updatedAt: new Date(),
        };

        const [saved] = await db.insert(organizationCourseConfig).values(values)
            .onConflictDoUpdate({
                target: [organizationCourseConfig.organizationId, organizationCourseConfig.courseId],
                set: values,
            }).returning();

        await recordAudit(req, {
            action: 'course_config.updated',
            entityType: 'organization_course_config',
            entityId: saved.id,
        });

        res.json({ message: 'Site details saved. Employees will see them inside this course.', config: saved });
    } catch (error) {
        console.error('Upsert course config error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};
