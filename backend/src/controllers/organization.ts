import { db } from '../db/index.js';
import { organizations, organizationMembers, users, enrollments, courses, certificates } from '../db/schema.js';
import { eq, and, inArray } from 'drizzle-orm';
import type { Response } from 'express';
import type { AuthRequest } from '../middleware/auth.js';
import { hashPassword } from '../utils/auth.js';
import { progressForCourse } from './enrollment.js';

const loadOrgForUser = async (userId: string) => {
    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user?.organizationId) return null;
    const [org] = await db.select().from(organizations).where(eq(organizations.id, user.organizationId)).limit(1);
    return { org, user };
};

/**
 * GET /api/orgs/mine
 * Current user's organization + their own member role.
 */
export const myOrganization = async (req: AuthRequest, res: Response) => {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ message: 'Unauthorized' });

    try {
        const ctx = await loadOrgForUser(userId);
        if (!ctx) {
            return res.json({ organization: null });
        }
        const { org, user } = ctx;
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
                createdAt: org.createdAt,
            },
            myRole: user.memberRole,
        });
    } catch (error) {
        console.error('My organization error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * GET /api/orgs/mine/members
 * Full roster: each member with role and membership status.
 */
export const orgMembers = async (req: AuthRequest, res: Response) => {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ message: 'Unauthorized' });

    try {
        const ctx = await loadOrgForUser(userId);
        if (!ctx) return res.status(404).json({ message: 'No organization for this account' });

        const rows = await db.select({
            userId: users.id,
            fullName: users.fullName,
            email: users.email,
            jobTitle: users.jobTitle,
            memberRole: organizationMembers.memberRole,
            status: organizationMembers.status,
            joinedAt: organizationMembers.joinedAt,
            invitedAt: organizationMembers.invitedAt,
        })
            .from(organizationMembers)
            .innerJoin(users, eq(organizationMembers.userId, users.id))
            .where(eq(organizationMembers.organizationId, ctx.org.id))
            .orderBy(organizationMembers.invitedAt);

        res.json({ members: rows });
    } catch (error) {
        console.error('Org members error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * POST /api/orgs/mine/knowledgeable-contact
 * Adds the employer's knowledgeable person (answers plan-specific learner Q&A).
 * Requires OWNER or ADMIN. The person gets a CORPORATE account + membership.
 */
export const addKnowledgeableContact = async (req: AuthRequest, res: Response) => {
    const actorId = req.user?.id;
    const { fullName, email, password, jobTitle } = req.body || {};

    if (!actorId) return res.status(401).json({ message: 'Unauthorized' });
    if (!fullName || !email) return res.status(400).json({ message: 'Full name and email are required' });

    try {
        const ctx = await loadOrgForUser(actorId);
        if (!ctx) return res.status(404).json({ message: 'No organization for this account' });

        if (!['OWNER', 'ADMIN'].includes(ctx.user.memberRole || '')) {
            return res.status(403).json({ message: 'Only owners and admins can add a knowledgeable contact' });
        }

        const normalizedEmail = email.toLowerCase();
        const [existing] = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);
        if (existing) {
            return res.status(400).json({ message: 'A user with this email already exists' });
        }

        const hashed = await hashPassword(password || 'VergeContact!2026');
        const [person] = await db.insert(users).values({
            fullName,
            email: normalizedEmail,
            password: hashed,
            jobTitle: jobTitle || null,
            role: 'GUARD',
            accountType: 'CORPORATE',
            organizationId: ctx.org.id,
            memberRole: 'KNOWLEDGEABLE_CONTACT',
            isActive: true,
        }).returning();

        await db.insert(organizationMembers).values({
            organizationId: ctx.org.id,
            userId: person.id,
            memberRole: 'KNOWLEDGEABLE_CONTACT',
            status: 'ACTIVE',
        });

        res.status(201).json({
            message: 'Knowledgeable contact added',
            user: { id: person.id, fullName: person.fullName, email: person.email, memberRole: person.memberRole },
        });
    } catch (error) {
        console.error('Add knowledgeable contact error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * POST /api/orgs/mine/invites
 * Invite an employee (or future admin/manager) by email. Creates an account
 * in INVITED state; they activate on first sign-in.
 */
export const inviteEmployee = async (req: AuthRequest, res: Response) => {
    const actorId = req.user?.id;
    const { fullName, email, jobTitle, role, password } = req.body || {};

    if (!actorId) return res.status(401).json({ message: 'Unauthorized' });
    if (!fullName || !email) return res.status(400).json({ message: 'Full name and email are required' });

    const memberRole = ['ADMIN', 'MANAGER', 'LEARNER', 'KNOWLEDGEABLE_CONTACT'].includes(role) ? role : 'LEARNER';

    try {
        const ctx = await loadOrgForUser(actorId);
        if (!ctx) return res.status(404).json({ message: 'No organization for this account' });

        if (!['OWNER', 'ADMIN'].includes(ctx.user.memberRole || '')) {
            return res.status(403).json({ message: 'Only owners and admins can invite employees' });
        }

        const normalizedEmail = email.toLowerCase();
        const [existing] = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);
        if (existing) {
            return res.status(400).json({ message: 'A user with this email already exists' });
        }

        const hashed = await hashPassword(password || 'VergeInvite!2026');
        const [invitee] = await db.insert(users).values({
            fullName,
            email: normalizedEmail,
            password: hashed,
            jobTitle: jobTitle || null,
            role: 'GUARD',
            accountType: 'CORPORATE',
            organizationId: ctx.org.id,
            memberRole,
            isActive: true,
        }).returning();

        await db.insert(organizationMembers).values({
            organizationId: ctx.org.id,
            userId: invitee.id,
            memberRole,
            status: 'INVITED',
            invitedByUserId: actorId,
        });

        res.status(201).json({
            message: `Invitation created for ${invitee.fullName}`,
            invite: {
                id: invitee.id,
                fullName: invitee.fullName,
                email: invitee.email,
                memberRole,
                status: 'INVITED',
            },
        });
    } catch (error) {
        console.error('Invite employee error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * POST /api/orgs/mine/roster
 * Bulk invite: accepts a CSV string (header: fullName,email,jobTitle,role)
 * or a JSON array of employees. Each row becomes an INVITED member.
 * Duplicate emails already in the system are skipped.
 */
export const uploadRoster = async (req: AuthRequest, res: Response) => {
    const actorId = req.user?.id;
    const { roster, employees } = req.body || {};

    if (!actorId) return res.status(401).json({ message: 'Unauthorized' });

    let rows: { fullName: string; email: string; jobTitle?: string; role?: string }[] = [];

    if (Array.isArray(employees)) {
        rows = employees;
    } else if (typeof roster === 'string' && roster.trim()) {
        const lines = roster.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        const hasHeader = lines.length > 0 && /fullname|email/i.test(lines[0]) && !lines[0].includes('@');
        const body = hasHeader ? lines.slice(1) : lines;
        rows = body.map((line) => {
            const parts = line.split(',').map((p) => p.trim());
            return { fullName: parts[0] || '', email: parts[1] || '', jobTitle: parts[2] || undefined, role: parts[3] || 'LEARNER' };
        });
    }

    if (!rows.length) return res.status(400).json({ message: 'Provide a roster CSV or employees array' });

    try {
        const ctx = await loadOrgForUser(actorId);
        if (!ctx) return res.status(404).json({ message: 'No organization for this account' });

        if (!['OWNER', 'ADMIN'].includes(ctx.user.memberRole || '')) {
            return res.status(403).json({ message: 'Only owners and admins can upload a roster' });
        }

        const existingEmails = new Set(
            (await db.select({ email: users.email }).from(users)).map((u) => u.email?.toLowerCase()).filter(Boolean)
        );

        const created = [];
        const skipped = [];
        for (const row of rows) {
            const email = (row.email || '').toLowerCase();
            if (!row.fullName || !email || !email.includes('@') || existingEmails.has(email)) {
                skipped.push(email || row.fullName);
                continue;
            }
            const memberRole: 'ADMIN' | 'MANAGER' | 'LEARNER' | 'KNOWLEDGEABLE_CONTACT' =
                ['ADMIN', 'MANAGER', 'LEARNER', 'KNOWLEDGEABLE_CONTACT'].includes(row.role || '')
                    ? (row.role as 'ADMIN' | 'MANAGER' | 'LEARNER' | 'KNOWLEDGEABLE_CONTACT')
                    : 'LEARNER';
            const hashed = await hashPassword('VergeInvite!2026');
            const [user] = await db.insert(users).values({
                fullName: row.fullName,
                email,
                password: hashed,
                jobTitle: row.jobTitle || null,
                role: 'GUARD',
                accountType: 'CORPORATE',
                organizationId: ctx.org.id,
                memberRole,
                isActive: true,
            }).returning();
            await db.insert(organizationMembers).values({
                organizationId: ctx.org.id,
                userId: user.id,
                memberRole,
                status: 'INVITED',
                invitedByUserId: actorId,
            });
            existingEmails.add(email);
            created.push({ id: user.id, fullName: user.fullName, email: user.email, memberRole });
        }

        res.status(201).json({
            message: `Roster uploaded: ${created.length} invited, ${skipped.length} skipped`,
            invited: created,
            skipped,
        });
    } catch (error) {
        console.error('Upload roster error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * PATCH /api/orgs/mine
 * Update organization settings: plan version, renewal cycle, employee count,
 * CA locations, training need. OWNER may also activate/suspend the org.
 */
export const updateOrganization = async (req: AuthRequest, res: Response) => {
    const actorId = req.user?.id;
    const { planVersion, renewalMonths, employeeCount, caLocations, trainingNeed, status } = req.body || {};

    if (!actorId) return res.status(401).json({ message: 'Unauthorized' });

    try {
        const ctx = await loadOrgForUser(actorId);
        if (!ctx) return res.status(404).json({ message: 'No organization for this account' });

        const canManage = ['OWNER', 'ADMIN'].includes(ctx.user.memberRole || '');
        if (!canManage) return res.status(403).json({ message: 'Only owners and admins can update organization settings' });

        if (status && status !== ctx.org.status && ctx.user.memberRole !== 'OWNER') {
            return res.status(403).json({ message: 'Only the owner can change organization status' });
        }

        const updateData: Record<string, unknown> = {};
        if (planVersion !== undefined) updateData.planVersion = planVersion;
        if (renewalMonths !== undefined) updateData.renewalMonths = Number(renewalMonths) || 12;
        if (employeeCount !== undefined) updateData.employeeCount = Number(employeeCount) || 0;
        if (caLocations !== undefined) updateData.caLocations = Array.isArray(caLocations) ? caLocations : [];
        if (trainingNeed !== undefined) updateData.trainingNeed = trainingNeed;
        if (status !== undefined && ['REQUESTED', 'ACTIVE', 'SUSPENDED'].includes(status)) updateData.status = status;
        updateData.updatedAt = new Date();

        const [updated] = await db.update(organizations)
            .set(updateData)
            .where(eq(organizations.id, ctx.org.id))
            .returning();

        res.json({
            message: 'Organization settings updated',
            organization: {
                id: updated.id,
                name: updated.name,
                status: updated.status,
                planVersion: updated.planVersion,
                renewalMonths: updated.renewalMonths,
                employeeCount: updated.employeeCount,
                caLocations: updated.caLocations,
                trainingNeed: updated.trainingNeed,
            },
        });
    } catch (error) {
        console.error('Update organization error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * POST /api/orgs/mine/assignments
 * Assign a course to an org member. Creates (or reactivates) a CORPORATE
 * enrollment for that person. OWNER/ADMIN only.
 */
export const assignCourse = async (req: AuthRequest, res: Response) => {
    const actorId = req.user?.id;
    const { userId, courseId } = req.body || {};

    if (!actorId) return res.status(401).json({ message: 'Unauthorized' });
    if (!userId || !courseId) return res.status(400).json({ message: 'userId and courseId are required' });

    try {
        const ctx = await loadOrgForUser(actorId);
        if (!ctx) return res.status(404).json({ message: 'No organization for this account' });

        if (!['OWNER', 'ADMIN'].includes(ctx.user.memberRole || '')) {
            return res.status(403).json({ message: 'Only owners and admins can assign courses' });
        }

        // The assignee must belong to the same organization
        const [member] = await db.select().from(organizationMembers)
            .where(and(
                eq(organizationMembers.organizationId, ctx.org.id),
                eq(organizationMembers.userId, userId),
            )).limit(1);
        if (!member) return res.status(404).json({ message: 'This user is not a member of your organization' });

        const [course] = await db.select().from(courses).where(eq(courses.id, courseId)).limit(1);
        if (!course) return res.status(404).json({ message: 'Course not found' });

        const [existing] = await db.select().from(enrollments)
            .where(and(eq(enrollments.userId, userId), eq(enrollments.courseId, courseId)))
            .limit(1);

        if (existing) {
            await db.update(enrollments)
                .set({ source: 'CORPORATE', status: 'ACTIVE', completedAt: null })
                .where(eq(enrollments.id, existing.id));
            return res.json({ message: 'Assignment reactivated', enrollment: { ...existing, source: 'CORPORATE', status: 'ACTIVE' } });
        }

        const [enrollment] = await db.insert(enrollments)
            .values({ userId, courseId, source: 'CORPORATE', status: 'ACTIVE' })
            .returning();

        res.status(201).json({ message: 'Course assigned', enrollment });
    } catch (error) {
        console.error('Assign course error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * GET /api/orgs/mine/completions
 * Per-employee completion monitoring: each member's assigned courses with
 * live progress and certificate status. OWNER/ADMIN/MANAGER.
 */
export const orgCompletions = async (req: AuthRequest, res: Response) => {
    const actorId = req.user?.id;
    if (!actorId) return res.status(401).json({ message: 'Unauthorized' });

    try {
        const ctx = await loadOrgForUser(actorId);
        if (!ctx) return res.status(404).json({ message: 'No organization for this account' });

        if (!['OWNER', 'ADMIN', 'MANAGER'].includes(ctx.user.memberRole || '')) {
            return res.status(403).json({ message: 'Only owners, admins, and managers can view completions' });
        }

        const members = await db.select({
            userId: users.id,
            fullName: users.fullName,
            email: users.email,
            memberRole: organizationMembers.memberRole,
        })
            .from(organizationMembers)
            .innerJoin(users, eq(organizationMembers.userId, users.id))
            .where(eq(organizationMembers.organizationId, ctx.org.id));

        const memberIds = members.map((m) => m.userId);
        const rows = memberIds.length > 0
            ? await db.select({
                enrollmentId: enrollments.id,
                source: enrollments.source,
                status: enrollments.status,
                enrolledAt: enrollments.enrolledAt,
                completedAt: enrollments.completedAt,
                userId: enrollments.userId,
                courseId: courses.id,
                courseTitle: courses.title,
                planVersion: courses.planVersion,
            })
                .from(enrollments)
                .innerJoin(courses, eq(enrollments.courseId, courses.id))
                .where(inArray(enrollments.userId, memberIds))
            : [];

        const certRows = memberIds.length > 0
            ? await db.select({
                userId: certificates.userId,
                courseId: certificates.courseId,
                certCode: certificates.certCode,
                issuedAt: certificates.issuedAt,
            }).from(certificates).where(inArray(certificates.userId, memberIds))
            : [];

        const certMap = new Map<string, typeof certRows[number]>();
        for (const c of certRows) certMap.set(`${c.userId}:${c.courseId}`, c);

        const result = [];
        for (const member of members) {
            const assignments = [];
            for (const row of rows.filter((r) => r.userId === member.userId)) {
                const progress = await progressForCourse(member.userId, row.courseId);
                const cert = certMap.get(`${member.userId}:${row.courseId}`);
                assignments.push({
                    enrollmentId: row.enrollmentId,
                    courseId: row.courseId,
                    courseTitle: row.courseTitle,
                    planVersion: row.planVersion,
                    source: row.source,
                    status: row.status,
                    enrolledAt: row.enrolledAt,
                    completedAt: row.completedAt,
                    progress,
                    certificate: cert ? { certCode: cert.certCode, issuedAt: cert.issuedAt } : null,
                });
            }
            result.push({ ...member, assignments });
        }

        res.json({ completions: result });
    } catch (error) {
        console.error('Org completions error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};
