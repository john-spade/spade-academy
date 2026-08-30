import sharp from 'sharp';
import QRCode from 'qrcode';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { db } from '../db/index.js';
import {
    certificates, users, courses, modules, lessons, quizzes, trainingRecords,
    planDocuments, planDocumentVersions, planAcknowledgements, organizationCourseConfig,
    companyQuestions, interactionOffers, qaContacts,
} from '../db/schema.js';
import { eq, and, desc, inArray } from 'drizzle-orm';
import type { Response } from 'express';
import { type AuthRequest, tenantScope } from '../middleware/auth.js';
import { uploadObject } from '../services/storage.js';
import { FRONTEND_URL, STORAGE_PUBLIC_URL, STORAGE_ENDPOINT, STORAGE_BUCKET } from '../config.js';

const fontPath = path.join(process.cwd(), 'public/fonts/Roboto-Bold.ttf');
let fontName = 'sans-serif';
if (fs.existsSync(fontPath)) {
    GlobalFonts.registerFromPath(fontPath, 'Roboto');
    fontName = 'Roboto';
}

// Training records are kept well past the Cal/OSHA one-year floor, so a
// multi-year dispute can still be answered from the platform.
const RECORD_RETENTION_YEARS = 5;

interface CertParams {
    recipientName: string;
    courseTitle: string;
    verificationUrl: string;
    certificateNumber: string;
    certificateTemplate?: string | null;
}

const publicStorageBase = () => STORAGE_PUBLIC_URL || `${STORAGE_ENDPOINT}/${STORAGE_BUCKET}`;

/**
 * Renders the certificate and stores it in object storage.
 *
 * Container filesystems are ephemeral: the previous build wrote PNGs under
 * public/uploads and lost every issued certificate on each deploy. The template
 * is still read from disk (it ships with the image), but output goes to S3.
 */
export async function renderCertificate({
    recipientName, courseTitle, verificationUrl, certificateNumber, certificateTemplate,
}: CertParams): Promise<string> {
    const publicDir = path.join(process.cwd(), 'public');
    const templateRelativePath = certificateTemplate?.replace(/^https?:\/\/[^/]+/i, '');
    const templatePath = templateRelativePath
        ? path.resolve(publicDir, `.${path.sep}${templateRelativePath.replace(/^[/\\]+/, '')}`)
        : path.join(publicDir, 'templates/certificate.png');

    if (!templatePath.startsWith(publicDir) || !fs.existsSync(templatePath)) {
        throw new Error('Certificate template was not found');
    }

    const qrBuffer = await QRCode.toBuffer(verificationUrl, {
        errorCorrectionLevel: 'H', margin: 1, width: 320,
        color: { dark: '#000000', light: '#ffffff' },
    });

    const textLayer = (text: string, height: number, size: number, color: string) => {
        const canvas = createCanvas(4000, height);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = color;
        ctx.font = `bold ${size}px ${fontName}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, 2000, height / 2);
        return canvas.toBuffer('image/png');
    };

    const nameBuffer = textLayer((recipientName || 'Unknown Recipient').trim().toUpperCase(), 400, 200, '#000000');
    const courseBuffer = textLayer(courseTitle.toUpperCase(), 200, 65, '#333333');

    /**
     * Scope disclaimer.
     *
     * Verge issues these under Spade's name against another company's legal
     * obligation, so the certificate has to say plainly what it is not: it is
     * not a licence, and it does not move responsibility for the employer's own
     * written plan or hazard assessment onto us. Cal/OSHA's own model plan
     * carries the equivalent caveat.
     */
    const disclaimerLines = [
        'This certificate documents completion of the named course on the date shown.',
        'It is not a government licence, registration, or professional certification.',
        'The employer remains responsible for its own written Workplace Violence',
        'Prevention Plan, its site-specific hazard assessment, and its recordkeeping.',
    ];

    const disclaimerLayer = () => {
        const lineHeight = 46;
        const canvas = createCanvas(4000, disclaimerLines.length * lineHeight + 20);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#5a5a5a';
        ctx.font = `34px ${fontName}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        disclaimerLines.forEach((line, index) => {
            ctx.fillText(line, 2000, 10 + lineHeight / 2 + index * lineHeight);
        });
        return canvas.toBuffer('image/png');
    };

    const disclaimerBuffer = disclaimerLayer();
    const disclaimerHeight = disclaimerLines.length * 46 + 20;

    // Anchor to the template's real height rather than a hardcoded offset, so a
    // template of a different size does not push the composite out of bounds.
    const templateMeta = await sharp(templatePath).metadata();
    const templateHeight = templateMeta.height ?? 3300;
    const disclaimerTop = Math.max(0, templateHeight - disclaimerHeight - 80);

    const png = await sharp(templatePath)
        .composite([
            { input: nameBuffer, top: 1280, left: 0 },
            { input: courseBuffer, top: 1520, left: 0 },
            { input: qrBuffer, top: 2750, left: 120 },
            { input: disclaimerBuffer, top: disclaimerTop, left: 0 },
        ])
        .png({ quality: 100 })
        .toBuffer();

    const key = `certificates/${certificateNumber}.png`;
    await uploadObject(key, png, 'image/png');
    return `${publicStorageBase()}/${key}`;
}

/**
 * Issues a certificate for one training cycle and writes the immutable
 * training record that backs it.
 *
 * The record captures the four data points Cal/OSHA requires, plus the exact
 * written-plan version the employee signed off on, so a later plan revision
 * cannot change what this record says they reviewed.
 */
export const generateCertificateLogic = async (userId: string, courseId: string, cycleKey: string) => {
    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    const [course] = await db.select().from(courses).where(eq(courses.id, courseId)).limit(1);
    if (!user || !course) throw new Error('User or course not found');

    const recipientName = user.fullName?.trim()
        || user.email?.split('@')[0]?.replace(/[._-]/g, ' ')
        || 'Verge Learner';

    const certCode = `VRG-${cycleKey}-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
    const verificationUrl = `${FRONTEND_URL}/verify-certificate/${certCode}`;

    const completedAt = new Date();
    const expiresAt = course.requiresAnnualRetraining
        ? new Date(completedAt.getFullYear(), completedAt.getMonth() + course.renewalMonths, completedAt.getDate())
        : null;

    const imageUrl = await renderCertificate({
        recipientName,
        courseTitle: course.title,
        verificationUrl,
        certificateNumber: certCode,
        certificateTemplate: course.certificateTemplate,
    });

    // Freeze the content structure as it stood at completion.
    const courseModules = await db.select({ id: modules.id, title: modules.title, order: modules.order })
        .from(modules).where(eq(modules.courseId, courseId)).orderBy(modules.order);

    const moduleIds = courseModules.map((m) => m.id);
    const [allLessons, allQuizzes] = await Promise.all([
        moduleIds.length ? db.select({ moduleId: lessons.moduleId, title: lessons.title, order: lessons.order })
            .from(lessons).where(inArray(lessons.moduleId, moduleIds)).orderBy(lessons.order) : [],
        moduleIds.length ? db.select({ moduleId: quizzes.moduleId, passMark: quizzes.passMark })
            .from(quizzes).where(inArray(quizzes.moduleId, moduleIds)) : [],
    ]);

    const contentModules = courseModules.map((module) => ({
        title: module.title,
        order: module.order,
        lessons: allLessons.filter((l) => l.moduleId === module.id).map(({ title, order }) => ({ title, order })),
        quizPassMark: allQuizzes.find((q) => q.moduleId === module.id)?.passMark ?? null,
    }));

    // Which written-plan version this employee actually signed off on.
    let planAcknowledgement: { versionLabel: string; versionId: string; acknowledgedAt: Date } | null = null;
    let planDocumentVersionId: string | null = null;
    if (user.organizationId) {
        const [ack] = await db.select({
            versionId: planDocumentVersions.id,
            versionLabel: planDocumentVersions.versionLabel,
            acknowledgedAt: planAcknowledgements.acknowledgedAt,
        }).from(planAcknowledgements)
            .innerJoin(planDocumentVersions, eq(planAcknowledgements.planDocumentVersionId, planDocumentVersions.id))
            .innerJoin(planDocuments, eq(planDocumentVersions.planDocumentId, planDocuments.id))
            .where(and(
                eq(planAcknowledgements.userId, userId),
                eq(planDocuments.organizationId, user.organizationId),
            ))
            .orderBy(desc(planAcknowledgements.acknowledgedAt))
            .limit(1);

        if (ack) {
            planDocumentVersionId = ack.versionId;
            planAcknowledgement = {
                versionId: ack.versionId,
                versionLabel: ack.versionLabel ?? '',
                acknowledgedAt: ack.acknowledgedAt,
            };
        }
    }

    // Employer-specific details in force at completion.
    let employerConfig = null;
    if (user.organizationId) {
        const [config] = await db.select().from(organizationCourseConfig)
            .where(and(
                eq(organizationCourseConfig.organizationId, user.organizationId),
                eq(organizationCourseConfig.courseId, courseId),
            )).limit(1);
        employerConfig = config ?? null;
    }

    const retainUntil = new Date(
        completedAt.getFullYear() + RECORD_RETENTION_YEARS, completedAt.getMonth(), completedAt.getDate(),
    );

    const [certificate] = await db.insert(certificates).values({
        userId, courseId, cycleKey, certCode, imageUrl, issuedAt: completedAt, expiresAt,
    }).onConflictDoUpdate({
        target: [certificates.userId, certificates.courseId, certificates.cycleKey],
        set: { imageUrl, issuedAt: completedAt, expiresAt },
    }).returning();

    /*
     * Evidence that the interactive opportunity was actually provided.
     *
     * This is the (F) requirement, and it is the part an inspector is most
     * likely to probe, so the record states plainly what happened: questions
     * asked and answered, or an attestation of none with the contact who was
     * shown as available at the time.
     */
    const askedQuestions = await db.select({
        question: companyQuestions.question,
        category: companyQuestions.category,
        askedAt: companyQuestions.askedAt,
        response: companyQuestions.response,
        respondedAt: companyQuestions.respondedAt,
        routedToName: companyQuestions.routedToName,
    }).from(companyQuestions)
        .where(and(eq(companyQuestions.userId, userId), eq(companyQuestions.courseId, courseId)));

    const [attestation] = await db.select({
        attestedNoQuestions: interactionOffers.attestedNoQuestions,
        contactShown: interactionOffers.contactShown,
        offeredAt: interactionOffers.offeredAt,
    }).from(interactionOffers)
        .where(and(
            eq(interactionOffers.userId, userId),
            eq(interactionOffers.courseId, courseId),
            eq(interactionOffers.attestedNoQuestions, true),
        )).limit(1);

    const designated = user.organizationId
        ? await db.select({
            fullName: qaContacts.fullName,
            jobTitle: qaContacts.jobTitle,
            email: qaContacts.email,
            phoneNumber: qaContacts.phoneNumber,
        }).from(qaContacts)
            .where(and(eq(qaContacts.organizationId, user.organizationId), eq(qaContacts.isActive, true)))
        : [];

    const interactiveQa = {
        statement: 'Interactive Q&A opportunity provided.',
        designatedContacts: designated,
        questionsAsked: askedQuestions.map((q) => ({
            question: q.question,
            category: q.category,
            askedAt: q.askedAt?.toISOString() ?? null,
            answer: q.response,
            answeredAt: q.respondedAt?.toISOString() ?? null,
            answeredBy: q.routedToName,
        })),
        attestedNoQuestions: Boolean(attestation?.attestedNoQuestions),
        attestationContactShown: attestation?.contactShown ?? null,
        offeredAt: attestation?.offeredAt?.toISOString() ?? null,
    };

    // Idempotent: re-running never appends a duplicate audit row.
    await db.insert(trainingRecords).values({
        userId,
        courseId,
        organizationId: user.organizationId,
        courseTitle: course.title,
        planVersion: course.planVersion,
        planDocumentVersionId,
        cycleKey,
        completedAt,
        expiresAt,
        retainUntil,
        contentSnapshot: {
            certificateCode: certCode,
            courseTitle: course.title,
            planVersion: course.planVersion,
            trainingSummary: course.trainingSummary,
            trainingFacilitator: {
                name: course.trainingFacilitatorName,
                qualifications: course.trainingFacilitatorQualifications,
            },
            attendee: { name: user.fullName, jobTitle: user.jobTitle, email: user.email },
            employerDetails: employerConfig ? {
                contactName: employerConfig.companyContactName,
                contactTitle: employerConfig.companyContactTitle,
                contactMethod: employerConfig.companyContactMethod,
                reportingProcedure: employerConfig.reportingProcedure,
                evacuationRoutes: employerConfig.evacuationRoutes,
            } : null,
            planAcknowledgement,
            interactiveQa,
            completedAt: completedAt.toISOString(),
            modules: contentModules,
        },
    }).onConflictDoNothing({
        target: [trainingRecords.userId, trainingRecords.courseId, trainingRecords.cycleKey],
    });

    return certificate;
};

export const getMyCertificates = async (req: AuthRequest, res: Response) => {
    const actor = req.user;
    if (!actor) return res.status(401).json({ message: 'Unauthorized' });
    try {
        const rows = await db.select({
            id: certificates.id,
            certCode: certificates.certCode,
            cycleKey: certificates.cycleKey,
            issuedAt: certificates.issuedAt,
            expiresAt: certificates.expiresAt,
            imageUrl: certificates.imageUrl,
            courseTitle: courses.title,
        }).from(certificates)
            .innerJoin(courses, eq(certificates.courseId, courses.id))
            .where(eq(certificates.userId, actor.id))
            .orderBy(desc(certificates.issuedAt));
        res.json(rows);
    } catch (error) {
        console.error('Get certificates error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * Public verification, reached from the QR code printed on every certificate.
 *
 * Returns only what a verifier needs to confirm the credential — no email, no
 * identifiers, nothing that turns a certificate into a data-disclosure route.
 */
export const verifyCertificate = async (req: AuthRequest, res: Response) => {
    const { code } = req.params;
    if (!code || typeof code !== 'string') {
        return res.status(400).json({ message: 'Invalid certificate code' });
    }
    try {
        const [cert] = await db.select({
            certCode: certificates.certCode,
            issuedAt: certificates.issuedAt,
            expiresAt: certificates.expiresAt,
            userName: users.fullName,
            courseTitle: courses.title,
            trainingSummary: courses.trainingSummary,
            facilitatorName: courses.trainingFacilitatorName,
            facilitatorQualifications: courses.trainingFacilitatorQualifications,
        }).from(certificates)
            .innerJoin(users, eq(certificates.userId, users.id))
            .innerJoin(courses, eq(certificates.courseId, courses.id))
            .where(eq(certificates.certCode, code))
            .limit(1);

        if (!cert) return res.status(404).json({ valid: false, message: 'No certificate matches that code.' });

        const expired = Boolean(cert.expiresAt && cert.expiresAt < new Date());
        res.json({ valid: !expired, expired, ...cert });
    } catch (error) {
        console.error('Verify certificate error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/** Certificates within the caller's tenant. */
export const getAllCertificates = async (req: AuthRequest, res: Response) => {
    const actor = req.user;
    if (!actor) return res.status(401).json({ message: 'Unauthorized' });

    try {
        const { organizationId, isPlatformAdmin } = tenantScope(req);
        const scopeOrgId = isPlatformAdmin && !actor.organizationId ? organizationId : actor.organizationId;

        if (!scopeOrgId) {
            return res.status(400).json({
                message: 'Name an organization to review. Certificates are not returned across all customers at once.',
            });
        }

        const memberIds = (await db.select({ id: users.id }).from(users)
            .where(eq(users.organizationId, scopeOrgId))).map((u) => u.id);

        if (memberIds.length === 0) return res.json([]);

        const rows = await db.select({
            id: certificates.id,
            certCode: certificates.certCode,
            cycleKey: certificates.cycleKey,
            issuedAt: certificates.issuedAt,
            expiresAt: certificates.expiresAt,
            imageUrl: certificates.imageUrl,
            userName: users.fullName,
            userJobTitle: users.jobTitle,
            courseTitle: courses.title,
        }).from(certificates)
            .innerJoin(users, eq(certificates.userId, users.id))
            .innerJoin(courses, eq(certificates.courseId, courses.id))
            .where(inArray(certificates.userId, memberIds))
            .orderBy(desc(certificates.issuedAt));

        res.json(rows);
    } catch (error) {
        console.error('Get all certificates error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};
