import { db } from '../db/index.js';
import {
    organizations, organizationMembers, users, enrollments, courses,
    certificates, invites, trainingRecords,
} from '../db/schema.js';
import { eq, and, inArray, count } from 'drizzle-orm';
import type { Response } from 'express';
import type { AuthRequest } from '../middleware/auth.js';
import { createSingleUseToken, unusablePassword } from '../utils/auth.js';
import { courseCompletionState, currentCycleKey } from './progress.js';
import { sendMail, inviteEmail, reminderEmail } from '../services/mailer.js';
import { recordAudit } from '../services/audit.js';
import { FRONTEND_URL, INVITE_TTL_DAYS } from '../config.js';

type AssignableRole = 'ADMIN' | 'MANAGER' | 'LEARNER' | 'KNOWLEDGEABLE_CONTACT';

const inviteUrl = (token: string) => `${FRONTEND_URL}/accept-invite?token=${token}`;

/** Seats in use: everyone on the roster who has not been removed. */
const seatsInUse = async (organizationId: string) => {
    const [row] = await db.select({ value: count() })
        .from(organizationMembers)
        .where(and(
            eq(organizationMembers.organizationId, organizationId),
            inArray(organizationMembers.status, ['INVITED', 'ACTIVE']),
        ));
    return Number(row?.value ?? 0);
};

/**
 * Creates an employee account plus a single-use invitation.
 *
 * The account is created with an unusable password nobody knows, so the only
 * route in is the emailed token. The previous build assigned a shared literal
 * to every invited person across every customer.
 */
const createInvitedMember = async (params: {
    organizationId: string;
    invitedByUserId: string;
    fullName: string;
    email: string;
    jobTitle?: string | null;
    memberRole: AssignableRole;
    membershipStatus?: 'INVITED' | 'ACTIVE';
    locale?: string;
}) => {
    const { token, tokenHash } = createSingleUseToken();
    const placeholder = await unusablePassword();
    const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 24 * 3600 * 1000);

    const created = await db.transaction(async (tx) => {
        const [user] = await tx.insert(users).values({
            fullName: params.fullName,
            email: params.email,
            password: placeholder,
            jobTitle: params.jobTitle || null,
            role: 'EMPLOYEE',
            accountType: 'CORPORATE',
            organizationId: params.organizationId,
            memberRole: params.memberRole,
            locale: (params.locale as any) || 'en',
            mustChangePassword: true,
            isActive: true,
        }).returning();

        await tx.insert(organizationMembers).values({
            organizationId: params.organizationId,
            userId: user.id,
            memberRole: params.memberRole,
            status: params.membershipStatus ?? 'INVITED',
            invitedByUserId: params.invitedByUserId,
        });

        await tx.insert(invites).values({
            organizationId: params.organizationId,
            userId: user.id,
            email: params.email,
            tokenHash,
            memberRole: params.memberRole,
            invitedByUserId: params.invitedByUserId,
            expiresAt,
        });

        return user;
    });

    return { user: created, token };
};

/** GET /api/orgs/mine */
export const myOrganization = async (req: AuthRequest, res: Response) => {
    const actor = req.user!;
    if (!actor.organizationId) return res.json({ organization: null, myRole: null });

    try {
        const [org] = await db.select().from(organizations)
            .where(eq(organizations.id, actor.organizationId)).limit(1);
        if (!org) return res.json({ organization: null, myRole: null });

        const used = await seatsInUse(org.id);

        res.json({
            organization: {
                id: org.id,
                name: org.name,
                status: org.status,
                planVersion: org.planVersion,
                renewalMonths: org.renewalMonths,
                employeeCount: org.employeeCount,
                caLocations: org.caLocations,
                trainingNeed: org.trainingNeed,
                defaultLocale: org.defaultLocale,
                seatsPurchased: org.seatsPurchased,
                seatsUsed: used,
                seatsRemaining: Math.max(0, org.seatsPurchased - used),
                createdAt: org.createdAt,
            },
            myRole: actor.memberRole,
        });
    } catch (error) {
        console.error('My organization error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/** GET /api/orgs/mine/members */
export const orgMembers = async (req: AuthRequest, res: Response) => {
    const orgId = req.user!.organizationId!;
    try {
        const rows = await db.select({
            userId: users.id,
            fullName: users.fullName,
            email: users.email,
            jobTitle: users.jobTitle,
            locale: users.locale,
            memberRole: organizationMembers.memberRole,
            status: organizationMembers.status,
            joinedAt: organizationMembers.joinedAt,
            invitedAt: organizationMembers.invitedAt,
            lastLoginAt: users.lastLoginAt,
            pendingPasswordSetup: users.mustChangePassword,
        }).from(organizationMembers)
            .innerJoin(users, eq(organizationMembers.userId, users.id))
            .where(eq(organizationMembers.organizationId, orgId))
            .orderBy(organizationMembers.invitedAt);

        res.json({ members: rows });
    } catch (error) {
        console.error('Org members error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/** POST /api/orgs/mine/knowledgeable-contact */
export const addKnowledgeableContact = async (req: AuthRequest, res: Response) => {
    const actor = req.user!;
    const orgId = actor.organizationId!;
    const { fullName, email, jobTitle } = req.body;

    try {
        const normalizedEmail = String(email).toLowerCase();
        const [existing] = await db.select({ id: users.id }).from(users)
            .where(eq(users.email, normalizedEmail)).limit(1);
        if (existing) return res.status(409).json({ message: 'Someone with this email already has an account.' });

        const [org] = await db.select({ name: organizations.name, defaultLocale: organizations.defaultLocale })
            .from(organizations).where(eq(organizations.id, orgId)).limit(1);

        const { user, token } = await createInvitedMember({
            organizationId: orgId,
            invitedByUserId: actor.id,
            fullName, email: normalizedEmail, jobTitle,
            memberRole: 'KNOWLEDGEABLE_CONTACT',
            membershipStatus: 'ACTIVE',
            locale: org?.defaultLocale,
        });

        const message = inviteEmail({ fullName, organizationName: org?.name ?? 'Your employer', url: inviteUrl(token) });
        const delivery = await sendMail({ ...message, to: normalizedEmail });

        await recordAudit(req, { action: 'org.knowledgeable_contact_added', entityType: 'user', entityId: user.id });

        res.status(201).json({
            message: delivery.delivered
                ? `${fullName} is now your knowledgeable contact and has been emailed a setup link.`
                : `${fullName} is now your knowledgeable contact. Email is not configured, so send them their setup link.`,
            user: { id: user.id, fullName: user.fullName, email: user.email, memberRole: user.memberRole },
            inviteUrl: delivery.delivered ? undefined : inviteUrl(token),
        });
    } catch (error) {
        console.error('Add knowledgeable contact error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/** POST /api/orgs/mine/invites */
export const inviteEmployee = async (req: AuthRequest, res: Response) => {
    const actor = req.user!;
    const orgId = actor.organizationId!;
    const { fullName, email, jobTitle, role } = req.body;
    const memberRole: AssignableRole = role ?? 'LEARNER';

    try {
        const [org] = await db.select().from(organizations).where(eq(organizations.id, orgId)).limit(1);
        if (!org) return res.status(404).json({ message: 'Organization not found' });

        const used = await seatsInUse(orgId);
        // Zero purchased seats previously read as 'no limit' rather than
        // 'no seats', so an unpaid organization could invite without bound.
        if (used >= org.seatsPurchased) {
            return res.status(409).json({
                message: org.seatsPurchased === 0
                    ? 'Your workspace has no seats yet. Talk to us to activate it before inviting your team.'
                    : `All ${org.seatsPurchased} of your seats are assigned. Add seats before inviting more people.`,
                code: 'SEAT_LIMIT_REACHED',
                seatsPurchased: org.seatsPurchased,
                seatsUsed: used,
            });
        }

        const normalizedEmail = String(email).toLowerCase();
        const [existing] = await db.select({ id: users.id }).from(users)
            .where(eq(users.email, normalizedEmail)).limit(1);
        if (existing) return res.status(409).json({ message: 'Someone with this email already has an account.' });

        const { user, token } = await createInvitedMember({
            organizationId: orgId,
            invitedByUserId: actor.id,
            fullName, email: normalizedEmail, jobTitle, memberRole,
            locale: org.defaultLocale,
        });

        const message = inviteEmail({ fullName, organizationName: org.name, url: inviteUrl(token) });
        const delivery = await sendMail({ ...message, to: normalizedEmail });

        await recordAudit(req, { action: 'org.employee_invited', entityType: 'user', entityId: user.id, detail: { memberRole } });

        res.status(201).json({
            message: delivery.delivered
                ? `Invitation emailed to ${fullName}.`
                : `${fullName} was added. Email is not configured, so send them their setup link.`,
            invite: { id: user.id, fullName, email: normalizedEmail, memberRole, status: 'INVITED' },
            inviteUrl: delivery.delivered ? undefined : inviteUrl(token),
        });
    } catch (error) {
        console.error('Invite employee error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/** POST /api/orgs/mine/invites/:userId/resend */
export const resendInvite = async (req: AuthRequest, res: Response) => {
    const actor = req.user!;
    const orgId = actor.organizationId!;
    const userId = req.params.userId as string;

    try {
        const [member] = await db.select({
            userId: users.id, fullName: users.fullName, email: users.email,
            memberRole: organizationMembers.memberRole, status: organizationMembers.status,
        }).from(organizationMembers)
            .innerJoin(users, eq(organizationMembers.userId, users.id))
            .where(and(
                eq(organizationMembers.organizationId, orgId),
                eq(organizationMembers.userId, userId),
            )).limit(1);

        if (!member) return res.status(404).json({ message: 'That person is not on your roster.' });
        if (member.status === 'ACTIVE') {
            return res.status(400).json({ message: `${member.fullName} has already set up their account.` });
        }

        // Retire any outstanding token before issuing a new one.
        await db.update(invites).set({ status: 'REVOKED' })
            .where(and(eq(invites.userId, userId), eq(invites.status, 'PENDING')));

        const { token, tokenHash } = createSingleUseToken();
        await db.insert(invites).values({
            organizationId: orgId,
            userId,
            email: member.email!,
            tokenHash,
            memberRole: member.memberRole,
            invitedByUserId: actor.id,
            expiresAt: new Date(Date.now() + INVITE_TTL_DAYS * 24 * 3600 * 1000),
        });

        const [org] = await db.select({ name: organizations.name }).from(organizations)
            .where(eq(organizations.id, orgId)).limit(1);

        const message = inviteEmail({
            fullName: member.fullName,
            organizationName: org?.name ?? 'Your employer',
            url: inviteUrl(token),
        });
        const delivery = await sendMail({ ...message, to: member.email! });

        await recordAudit(req, { action: 'org.invite_resent', entityType: 'user', entityId: userId });

        res.json({
            message: delivery.delivered
                ? `A fresh invitation is on its way to ${member.fullName}.`
                : 'Email is not configured, so send them this setup link.',
            inviteUrl: delivery.delivered ? undefined : inviteUrl(token),
        });
    } catch (error) {
        console.error('Resend invite error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * DELETE /api/orgs/mine/members/:userId
 *
 * Releases the seat and revokes access without deleting the person. Their
 * training records must survive: they are the employer's evidence that the
 * training happened, and Cal/OSHA retention does not end at termination.
 */
export const removeMember = async (req: AuthRequest, res: Response) => {
    const actor = req.user!;
    const orgId = actor.organizationId!;
    const userId = req.params.userId as string;

    if (userId === actor.id) {
        return res.status(400).json({ message: 'You cannot remove your own account.' });
    }

    try {
        const [member] = await db.select().from(organizationMembers)
            .where(and(
                eq(organizationMembers.organizationId, orgId),
                eq(organizationMembers.userId, userId),
            )).limit(1);
        if (!member) return res.status(404).json({ message: 'That person is not on your roster.' });
        if (member.memberRole === 'OWNER') {
            return res.status(403).json({ message: 'The organization owner cannot be removed.' });
        }

        await db.transaction(async (tx) => {
            await tx.update(organizationMembers).set({ status: 'REMOVED' })
                .where(eq(organizationMembers.id, member.id));
            await tx.update(users).set({ isActive: false }).where(eq(users.id, userId));
            await tx.update(invites).set({ status: 'REVOKED' })
                .where(and(eq(invites.userId, userId), eq(invites.status, 'PENDING')));
        });

        await recordAudit(req, { action: 'org.member_removed', entityType: 'user', entityId: userId });

        res.json({ message: 'Access revoked and the seat released. Their training records are retained.' });
    } catch (error) {
        console.error('Remove member error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/** POST /api/orgs/mine/roster — bulk invite from CSV or JSON. */
export const uploadRoster = async (req: AuthRequest, res: Response) => {
    const actor = req.user!;
    const orgId = actor.organizationId!;
    const { roster, employees } = req.body || {};

    let rows: { fullName: string; email: string; jobTitle?: string; role?: string }[] = [];

    if (Array.isArray(employees)) {
        rows = employees;
    } else if (typeof roster === 'string' && roster.trim()) {
        const lines = roster.split(/\r?\n/).map((l: string) => l.trim()).filter(Boolean);
        const hasHeader = lines.length > 0 && /fullname|email/i.test(lines[0]) && !lines[0].includes('@');
        rows = (hasHeader ? lines.slice(1) : lines).map((line: string) => {
            const parts = line.split(',').map((p) => p.trim());
            return { fullName: parts[0] || '', email: parts[1] || '', jobTitle: parts[2] || undefined, role: parts[3] || 'LEARNER' };
        });
    }

    if (!rows.length) return res.status(400).json({ message: 'Paste a roster CSV or send an employees array.' });
    if (rows.length > 1000) return res.status(413).json({ message: 'Upload at most 1000 people at a time.' });

    try {
        const [org] = await db.select().from(organizations).where(eq(organizations.id, orgId)).limit(1);
        if (!org) return res.status(404).json({ message: 'Organization not found' });

        const used = await seatsInUse(orgId);
        const available = Math.max(0, org.seatsPurchased - used);

        // One query, not one per row: the old version loaded every user on the
        // platform to build its duplicate set.
        const candidateEmails = rows
            .map((row) => (row.email || '').toLowerCase())
            .filter((email) => email.includes('@'));
        const taken = new Set(
            (candidateEmails.length
                ? await db.select({ email: users.email }).from(users).where(inArray(users.email, candidateEmails))
                : []
            ).map((u) => u.email?.toLowerCase()).filter(Boolean) as string[],
        );

        const created: { id: string; fullName: string; email: string; memberRole: string }[] = [];
        const skipped: { email: string; reason: string }[] = [];
        const undelivered: { email: string; inviteUrl: string }[] = [];

        for (const row of rows) {
            const email = (row.email || '').toLowerCase();

            if (!row.fullName || !email.includes('@')) {
                skipped.push({ email: email || row.fullName || '(blank row)', reason: 'Missing a name or a valid email' });
                continue;
            }
            if (taken.has(email)) {
                skipped.push({ email, reason: 'Already has an account' });
                continue;
            }
            if (created.length >= available) {
                skipped.push({ email, reason: 'No seats remaining' });
                continue;
            }

            const memberRole: AssignableRole = ['ADMIN', 'MANAGER', 'LEARNER', 'KNOWLEDGEABLE_CONTACT'].includes(row.role || '')
                ? (row.role as AssignableRole) : 'LEARNER';

            const { user, token } = await createInvitedMember({
                organizationId: orgId,
                invitedByUserId: actor.id,
                fullName: row.fullName,
                email,
                jobTitle: row.jobTitle,
                memberRole,
                locale: org.defaultLocale,
            });

            const message = inviteEmail({ fullName: row.fullName, organizationName: org.name, url: inviteUrl(token) });
            const delivery = await sendMail({ ...message, to: email });
            if (!delivery.delivered) undelivered.push({ email, inviteUrl: inviteUrl(token) });

            taken.add(email);
            created.push({ id: user.id, fullName: user.fullName, email: email, memberRole });
        }

        await recordAudit(req, {
            action: 'org.roster_uploaded',
            entityType: 'organization',
            entityId: orgId,
            detail: { invited: created.length, skipped: skipped.length },
        });

        const seatNote = created.length < rows.length && available !== Number.POSITIVE_INFINITY
            ? ` You have ${Math.max(0, available - created.length)} seats left.` : '';

        res.status(201).json({
            message: `${created.length} invited, ${skipped.length} skipped.${seatNote}`,
            invited: created,
            skipped,
            undelivered: undelivered.length ? undelivered : undefined,
        });
    } catch (error) {
        console.error('Upload roster error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/** PATCH /api/orgs/mine */
export const updateOrganization = async (req: AuthRequest, res: Response) => {
    const actor = req.user!;
    const orgId = actor.organizationId!;
    const { planVersion, renewalMonths, employeeCount, caLocations, trainingNeed, status, seatsPurchased, defaultLocale } = req.body;

    try {
        const [org] = await db.select().from(organizations).where(eq(organizations.id, orgId)).limit(1);
        if (!org) return res.status(404).json({ message: 'Organization not found' });

        if (status && status !== org.status && actor.memberRole !== 'OWNER') {
            return res.status(403).json({ message: 'Only the owner can change organization status.' });
        }
        // Seat counts are a commercial term, not a self-service setting.
        if (seatsPurchased !== undefined && actor.role !== 'ADMIN') {
            return res.status(403).json({ message: 'Contact Verge to change your seat count.' });
        }

        const updateData: Record<string, unknown> = { updatedAt: new Date() };
        if (planVersion !== undefined) updateData.planVersion = planVersion;
        if (renewalMonths !== undefined) updateData.renewalMonths = renewalMonths;
        if (employeeCount !== undefined) updateData.employeeCount = employeeCount;
        if (caLocations !== undefined) updateData.caLocations = caLocations;
        if (trainingNeed !== undefined) updateData.trainingNeed = trainingNeed;
        if (defaultLocale !== undefined) updateData.defaultLocale = defaultLocale;
        if (status !== undefined) updateData.status = status;
        if (seatsPurchased !== undefined) updateData.seatsPurchased = seatsPurchased;

        const [updated] = await db.update(organizations).set(updateData)
            .where(eq(organizations.id, orgId)).returning();

        await recordAudit(req, { action: 'org.updated', entityType: 'organization', entityId: orgId, detail: updateData });

        res.json({ message: 'Organization settings saved.', organization: updated });
    } catch (error) {
        console.error('Update organization error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/** POST /api/orgs/mine/assignments */
export const assignCourse = async (req: AuthRequest, res: Response) => {
    const actor = req.user!;
    const orgId = actor.organizationId!;
    const { userId, courseId, dueAt } = req.body;

    try {
        const [member] = await db.select().from(organizationMembers)
            .where(and(
                eq(organizationMembers.organizationId, orgId),
                eq(organizationMembers.userId, userId),
                inArray(organizationMembers.status, ['INVITED', 'ACTIVE']),
            )).limit(1);
        if (!member) return res.status(404).json({ message: 'That person is not on your roster.' });

        const [course] = await db.select().from(courses).where(eq(courses.id, courseId)).limit(1);
        if (!course) return res.status(404).json({ message: 'Course not found' });
        if (!course.isPublished) return res.status(400).json({ message: 'That course is not published yet.' });

        const cycleKey = currentCycleKey(course.requiresAnnualRetraining);

        const [enrollment] = await db.insert(enrollments)
            .values({
                userId, courseId, source: 'CORPORATE', status: 'ACTIVE',
                cycleKey, dueAt: dueAt ?? null,
            })
            .onConflictDoUpdate({
                target: [enrollments.userId, enrollments.courseId],
                set: { source: 'CORPORATE', status: 'ACTIVE', cycleKey, dueAt: dueAt ?? null, completedAt: null },
            })
            .returning();

        await recordAudit(req, {
            action: 'org.course_assigned',
            entityType: 'enrollment',
            entityId: enrollment.id,
            detail: { userId, courseId },
        });

        res.status(201).json({ message: `${course.title} assigned.`, enrollment });
    } catch (error) {
        console.error('Assign course error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/** GET /api/orgs/mine/completions — the Live Audit Dashboard data. */
export const orgCompletions = async (req: AuthRequest, res: Response) => {
    const orgId = req.user!.organizationId!;

    try {
        const members = await db.select({
            userId: users.id,
            fullName: users.fullName,
            email: users.email,
            jobTitle: users.jobTitle,
            memberRole: organizationMembers.memberRole,
            membershipStatus: organizationMembers.status,
        }).from(organizationMembers)
            .innerJoin(users, eq(organizationMembers.userId, users.id))
            .where(and(
                eq(organizationMembers.organizationId, orgId),
                inArray(organizationMembers.status, ['INVITED', 'ACTIVE']),
            ));

        const memberIds = members.map((m) => m.userId);
        if (memberIds.length === 0) return res.json({ completions: [] });

        // Fetch enrollments and certificates in two queries rather than per row.
        const [rows, certRows] = await Promise.all([
            db.select({
                enrollmentId: enrollments.id,
                source: enrollments.source,
                status: enrollments.status,
                cycleKey: enrollments.cycleKey,
                dueAt: enrollments.dueAt,
                enrolledAt: enrollments.enrolledAt,
                completedAt: enrollments.completedAt,
                userId: enrollments.userId,
                courseId: courses.id,
                courseTitle: courses.title,
                planVersion: courses.planVersion,
            }).from(enrollments)
                .innerJoin(courses, eq(enrollments.courseId, courses.id))
                .where(inArray(enrollments.userId, memberIds)),
            db.select({
                userId: certificates.userId, courseId: certificates.courseId,
                certCode: certificates.certCode, issuedAt: certificates.issuedAt,
                expiresAt: certificates.expiresAt, imageUrl: certificates.imageUrl,
            }).from(certificates).where(inArray(certificates.userId, memberIds)),
        ]);

        const certMap = new Map(certRows.map((c) => [`${c.userId}:${c.courseId}`, c]));

        const completions = await Promise.all(members.map(async (member) => {
            const assignments = await Promise.all(
                rows.filter((r) => r.userId === member.userId).map(async (row) => {
                    const progress = await courseCompletionState(member.userId, row.courseId);
                    const cert = certMap.get(`${member.userId}:${row.courseId}`);
                    const overdue = Boolean(row.dueAt && !cert && row.dueAt < new Date());
                    return {
                        enrollmentId: row.enrollmentId,
                        courseId: row.courseId,
                        courseTitle: row.courseTitle,
                        planVersion: row.planVersion,
                        source: row.source,
                        status: row.status,
                        cycleKey: row.cycleKey,
                        dueAt: row.dueAt,
                        overdue,
                        enrolledAt: row.enrolledAt,
                        completedAt: row.completedAt,
                        progress: {
                            totalModules: progress.totalGates,
                            completedModules: progress.clearedGates,
                            completionPercent: progress.completionPercent,
                            isComplete: progress.isComplete,
                        },
                        certificate: cert
                            ? { certCode: cert.certCode, issuedAt: cert.issuedAt, expiresAt: cert.expiresAt, imageUrl: cert.imageUrl }
                            : null,
                    };
                }),
            );
            return { ...member, assignments };
        }));

        res.json({ completions });
    } catch (error) {
        console.error('Org completions error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * POST /api/orgs/mine/reminders
 *
 * Emails everyone with an incomplete assignment. Returns what actually
 * happened rather than claiming success, so an administrator can tell the
 * difference between "sent" and "email is not configured".
 */
export const sendReminders = async (req: AuthRequest, res: Response) => {
    const orgId = req.user!.organizationId!;

    try {
        const memberIds = (await db.select({ userId: organizationMembers.userId })
            .from(organizationMembers)
            .where(and(
                eq(organizationMembers.organizationId, orgId),
                inArray(organizationMembers.status, ['INVITED', 'ACTIVE']),
            ))).map((m) => m.userId);

        if (memberIds.length === 0) return res.json({ message: 'No one on the roster yet.', sent: 0 });

        const open = await db.select({
            userId: enrollments.userId,
            courseId: enrollments.courseId,
            courseTitle: courses.title,
            dueAt: enrollments.dueAt,
            fullName: users.fullName,
            email: users.email,
        }).from(enrollments)
            .innerJoin(courses, eq(enrollments.courseId, courses.id))
            .innerJoin(users, eq(enrollments.userId, users.id))
            .where(and(
                inArray(enrollments.userId, memberIds),
                eq(enrollments.status, 'ACTIVE'),
            ));

        let sent = 0;
        let skipped = 0;
        for (const row of open) {
            const state = await courseCompletionState(row.userId, row.courseId);
            if (state.isComplete || !row.email) { skipped += 1; continue; }

            const message = reminderEmail({
                fullName: row.fullName,
                courseTitle: row.courseTitle,
                url: `${FRONTEND_URL}/training`,
                dueAt: row.dueAt,
            });
            const delivery = await sendMail({ ...message, to: row.email });
            if (delivery.delivered) sent += 1; else skipped += 1;
        }

        await recordAudit(req, { action: 'org.reminders_sent', entityType: 'organization', entityId: orgId, detail: { sent } });

        res.json({
            message: sent > 0
                ? `${sent} reminder${sent === 1 ? '' : 's'} sent.`
                : 'No reminders were delivered. Check that email is configured.',
            sent,
            skipped,
        });
    } catch (error) {
        console.error('Send reminders error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};
