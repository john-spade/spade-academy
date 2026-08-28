import { db } from '../db/index.js';
import {
    users, userModuleProgress, userLessonProgress, quizAttempts, certificates,
    notifications, enrollments, organizationMembers, invites, passwordResets,
    companyQuestions, interactionOffers, planAcknowledgements, trainingRecords,
} from '../db/schema.js';
import { eq, and, count, sql, inArray, desc } from 'drizzle-orm';
import type { Response } from 'express';
import type { AuthRequest } from '../middleware/auth.js';
import { hashPassword, createSingleUseToken, unusablePassword, validatePasswordStrength } from '../utils/auth.js';
import { recordAudit } from '../services/audit.js';
import { sendMail, inviteEmail } from '../services/mailer.js';
import { FRONTEND_URL, INVITE_TTL_DAYS } from '../config.js';

/** A user row without its credential. Never return the password hash. */
const publicUser = (user: Record<string, any>) => {
    const { password, ...rest } = user;
    return rest;
};

/**
 * Platform-staff user listing.
 *
 * The previous version ran roughly six queries per user to compute progress,
 * loading every module on the platform each time. Progress is now aggregated
 * in a handful of grouped queries instead.
 */
export const getUsers = async (req: AuthRequest, res: Response) => {
    try {
        const roleFilter = req.query.role as string | undefined;
        const wantsLearners = roleFilter === 'EMPLOYEE' || roleFilter === 'GUARD';

        const where = roleFilter
            ? wantsLearners
                ? inArray(users.role, ['EMPLOYEE', 'GUARD'])
                : eq(users.role, roleFilter as 'ADMIN')
            : undefined;

        const rows = await db.select({
            id: users.id,
            employeeId: users.employeeId,
            fullName: users.fullName,
            email: users.email,
            jobTitle: users.jobTitle,
            role: users.role,
            accountType: users.accountType,
            organizationId: users.organizationId,
            memberRole: users.memberRole,
            locale: users.locale,
            isActive: users.isActive,
            mustChangePassword: users.mustChangePassword,
            lastLoginAt: users.lastLoginAt,
            createdAt: users.createdAt,
        }).from(users).where(where).orderBy(desc(users.createdAt));

        if (!wantsLearners || rows.length === 0) return res.json(rows);

        const ids = rows.map((r) => r.id);

        const [enrollmentCounts, certCounts, attemptStats] = await Promise.all([
            db.select({ userId: enrollments.userId, total: count() })
                .from(enrollments).where(inArray(enrollments.userId, ids)).groupBy(enrollments.userId),
            db.select({ userId: certificates.userId, total: count() })
                .from(certificates).where(inArray(certificates.userId, ids)).groupBy(certificates.userId),
            db.select({
                userId: quizAttempts.userId,
                attempts: count(),
                avgScore: sql<number>`ROUND(AVG(${quizAttempts.score}))`.mapWith(Number),
            }).from(quizAttempts).where(inArray(quizAttempts.userId, ids)).groupBy(quizAttempts.userId),
        ]);

        const enrolledBy = new Map(enrollmentCounts.map((r) => [r.userId, Number(r.total)]));
        const certsBy = new Map(certCounts.map((r) => [r.userId, Number(r.total)]));
        const attemptsBy = new Map(attemptStats.map((r) => [r.userId, r]));

        res.json(rows.map((row) => {
            const assigned = enrolledBy.get(row.id) ?? 0;
            const completed = certsBy.get(row.id) ?? 0;
            const stats = attemptsBy.get(row.id);
            return {
                ...row,
                assignedCourses: assigned,
                completedCourses: completed,
                progress: assigned > 0 ? `${Math.round((completed / assigned) * 100)}%` : '0%',
                score: stats?.avgScore ? `${stats.avgScore}/100` : '—',
                attempts: stats ? Number(stats.attempts) : 0,
            };
        }));
    } catch (error) {
        console.error('Fetch users error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * Creates an account from the Verge staff console.
 *
 * No default password: either a caller-supplied strong one, or an unusable
 * placeholder plus an emailed setup link.
 */
export const createUser = async (req: AuthRequest, res: Response) => {
    const { fullName, email, password, role, employeeId, jobTitle, locale } = req.body;

    if (!fullName || !email) {
        return res.status(400).json({ message: 'A full name and email are required.' });
    }
    if (password) {
        const weak = validatePasswordStrength(password);
        if (weak) return res.status(400).json({ message: weak });
    }

    try {
        const normalizedEmail = String(email).toLowerCase();
        const [existing] = await db.select({ id: users.id }).from(users)
            .where(eq(users.email, normalizedEmail)).limit(1);
        if (existing) return res.status(409).json({ message: 'Someone with this email already has an account.' });

        const [newUser] = await db.insert(users).values({
            fullName,
            email: normalizedEmail,
            jobTitle: jobTitle || null,
            password: password ? await hashPassword(password) : await unusablePassword(),
            role: role === 'ADMIN' ? 'ADMIN' : 'EMPLOYEE',
            employeeId: employeeId || null,
            locale: locale || 'en',
            mustChangePassword: !password,
        }).returning();

        let setupUrl: string | undefined;
        if (!password) {
            const { token, tokenHash } = createSingleUseToken();
            // Staff-created accounts sit outside an organization, so the invite
            // row carries no org; the token still works for password setup.
            await db.insert(passwordResets).values({
                userId: newUser.id,
                tokenHash,
                expiresAt: new Date(Date.now() + INVITE_TTL_DAYS * 24 * 3600 * 1000),
            });
            setupUrl = `${FRONTEND_URL}/reset-password?token=${token}`;
            const message = inviteEmail({ fullName, organizationName: 'Verge Academy', url: setupUrl });
            const delivery = await sendMail({ ...message, to: normalizedEmail });
            if (delivery.delivered) setupUrl = undefined;
        }

        await recordAudit(req, { action: 'user.created', entityType: 'user', entityId: newUser.id });

        res.status(201).json({ user: publicUser(newUser), setupUrl });
    } catch (error: any) {
        console.error('Create user error:', error);
        if (error?.code === '23505') {
            return res.status(409).json({ message: 'An account with that email or employee ID already exists.' });
        }
        res.status(500).json({ message: 'Internal server error' });
    }
};

export const updateUser = async (req: AuthRequest, res: Response) => {
    const { id } = req.params;
    const { fullName, email, password, role, employeeId, jobTitle, isActive, locale } = req.body;

    if (password) {
        const weak = validatePasswordStrength(password);
        if (weak) return res.status(400).json({ message: weak });
    }

    try {
        const updateData: Record<string, unknown> = {};
        if (fullName) updateData.fullName = fullName;
        if (email) updateData.email = String(email).toLowerCase();
        if (role) updateData.role = role === 'ADMIN' ? 'ADMIN' : 'EMPLOYEE';
        if (employeeId) updateData.employeeId = employeeId;
        if (jobTitle !== undefined) updateData.jobTitle = jobTitle || null;
        if (locale) updateData.locale = locale;
        if (isActive !== undefined) updateData.isActive = Boolean(isActive);
        if (password) {
            updateData.password = await hashPassword(password);
            updateData.mustChangePassword = false;
        }

        if (Object.keys(updateData).length === 0) {
            return res.status(400).json({ message: 'Nothing to update.' });
        }

        const [updatedUser] = await db.update(users).set(updateData)
            .where(eq(users.id, id as string)).returning();

        if (!updatedUser) return res.status(404).json({ message: 'User not found' });

        await recordAudit(req, {
            action: 'user.updated',
            entityType: 'user',
            entityId: id as string,
            detail: { fields: Object.keys(updateData).filter((k) => k !== 'password') },
        });

        res.json(publicUser(updatedUser));
    } catch (error) {
        console.error('Update user error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * Deactivates an account, or hard-deletes one that has no compliance history.
 *
 * A person with training records is never deleted: those records are the
 * employer's evidence that training happened, and Cal/OSHA retention does not
 * end when someone leaves. Deactivating revokes access and keeps the proof.
 */
export const deleteUser = async (req: AuthRequest, res: Response) => {
    const id = req.params.id as string;

    if (id === req.user?.id) {
        return res.status(400).json({ message: 'You cannot delete your own account.' });
    }

    try {
        const [target] = await db.select({ id: users.id, fullName: users.fullName })
            .from(users).where(eq(users.id, id)).limit(1);
        if (!target) return res.status(404).json({ message: 'User not found' });

        const [[records], [certs]] = await Promise.all([
            db.select({ value: count() }).from(trainingRecords).where(eq(trainingRecords.userId, id)),
            db.select({ value: count() }).from(certificates).where(eq(certificates.userId, id)),
        ]);

        const hasHistory = Number(records?.value ?? 0) > 0 || Number(certs?.value ?? 0) > 0;

        if (hasHistory) {
            await db.update(users).set({ isActive: false }).where(eq(users.id, id));
            await recordAudit(req, { action: 'user.deactivated', entityType: 'user', entityId: id });
            return res.json({
                message: `${target.fullName} has been deactivated. Their training records are retained for compliance and were not deleted.`,
                deactivated: true,
            });
        }

        await db.transaction(async (tx) => {
            await tx.delete(notifications).where(eq(notifications.userId, id));
            await tx.delete(quizAttempts).where(eq(quizAttempts.userId, id));
            await tx.delete(userModuleProgress).where(eq(userModuleProgress.userId, id));
            await tx.delete(userLessonProgress).where(eq(userLessonProgress.userId, id));
            await tx.delete(interactionOffers).where(eq(interactionOffers.userId, id));
            await tx.delete(planAcknowledgements).where(eq(planAcknowledgements.userId, id));
            await tx.delete(companyQuestions).where(eq(companyQuestions.userId, id));
            await tx.delete(enrollments).where(eq(enrollments.userId, id));
            await tx.delete(invites).where(eq(invites.userId, id));
            await tx.delete(passwordResets).where(eq(passwordResets.userId, id));
            await tx.delete(organizationMembers).where(eq(organizationMembers.userId, id));
            await tx.delete(users).where(eq(users.id, id));
        });

        await recordAudit(req, { action: 'user.deleted', entityType: 'user', entityId: id });
        res.json({ message: `${target.fullName} was removed.`, deactivated: false });
    } catch (error) {
        console.error('Delete user error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};
