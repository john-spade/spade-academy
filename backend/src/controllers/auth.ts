import type { Request, Response } from 'express';
import { db } from '../db/index.js';
import { users, organizations, organizationMembers, invites, passwordResets, emailVerifications } from '../db/schema.js';
import { eq, and, isNull } from 'drizzle-orm';
import {
    comparePassword,
    generateAccessToken,
    generateRefreshToken,
    verifyRefreshToken,
    hashPassword,
    createSingleUseToken,
    hashToken,
    validatePasswordStrength,
} from '../utils/auth.js';
import { FRONTEND_URL, PASSWORD_RESET_TTL_MINUTES, EMAIL_VERIFY_TTL_HOURS } from '../config.js';
import { sendMail, verifyEmailEmail, passwordResetEmail } from '../services/mailer.js';
import { firebaseEnabled, ensureFirebaseUser, mintCustomToken, isEmailVerifiedInFirebase } from '../services/firebase.js';
import { recordAudit } from '../services/audit.js';
import type { AuthRequest } from '../middleware/auth.js';

// Short unique human-readable identifier for accounts that do not come from an
// employer roster (personal learners and corporate owners).
const generateEmployeeId = () => `VX-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

const toPublicUser = (user: any) => ({
    id: user.id,
    employeeId: user.employeeId,
    fullName: user.fullName,
    email: user.email,
    jobTitle: user.jobTitle,
    role: user.role,
    accountType: user.accountType,
    organizationId: user.organizationId,
    memberRole: user.memberRole,
    locale: user.locale,
    mustChangePassword: user.mustChangePassword,
    // Null until the address proves it can receive mail. Drives the banner.
    emailVerifiedAt: user.emailVerifiedAt ?? null,
    isActive: user.isActive,
});

const issueTokens = (user: { id: string; role: string }) => ({
    accessToken: generateAccessToken(user),
    refreshToken: generateRefreshToken(user),
});

/**
 * Issues a fresh confirmation link and mails it.
 *
 * Any earlier unused token for the same account is spent first, so a resend
 * invalidates the previous link rather than leaving several live at once.
 * Delivery never blocks registration: the account exists either way and the
 * link can be reissued from the banner in the app.
 */
const sendEmailVerification = async (user: { id: string; fullName: string; email: string | null }) => {
    if (!user.email) return;

    await db.update(emailVerifications)
        .set({ usedAt: new Date() })
        .where(and(eq(emailVerifications.userId, user.id), isNull(emailVerifications.usedAt)));

    const { token, tokenHash } = createSingleUseToken();
    await db.insert(emailVerifications).values({
        userId: user.id,
        tokenHash,
        expiresAt: new Date(Date.now() + EMAIL_VERIFY_TTL_HOURS * 3_600_000),
    });

    const message = verifyEmailEmail({
        fullName: user.fullName,
        url: `${FRONTEND_URL}/verify-email?token=${token}`,
        hours: EMAIL_VERIFY_TTL_HOURS,
    });
    await sendMail({ ...message, to: user.email });
};

/**
 * PERSONAL onboarding: fast, self-service.
 * Name, email, password -> optional training path -> enroll -> personal dashboard.
 */
export const registerPersonal = async (req: Request, res: Response) => {
    const { fullName, email, password, jobTitle, locale } = req.body || {};

    const weak = validatePasswordStrength(password);
    if (weak) return res.status(400).json({ message: weak });

    try {
        const normalizedEmail = String(email).toLowerCase();
        const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, normalizedEmail)).limit(1);
        if (existing) {
            return res.status(409).json({ message: 'An account with this email already exists' });
        }

        const [user] = await db.insert(users).values({
            fullName,
            email: normalizedEmail,
            password: await hashPassword(password),
            employeeId: generateEmployeeId(),
            jobTitle: jobTitle || null,
            role: 'EMPLOYEE',
            accountType: 'PERSONAL',
            locale: locale || 'en',
            isActive: true,
        }).returning();

        await sendEmailVerification(user);

        return res.status(201).json({ user: toPublicUser(user), ...issueTokens(user) });
    } catch (error) {
        console.error('Personal registration error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * CORPORATE onboarding: guided organization setup.
 * Company, admin, work email, size, CA locations, training need -> organization
 * (REQUESTED until Verge activates billing/roster) + owner account + membership.
 */
export const registerCorporate = async (req: Request, res: Response) => {
    const {
        organizationName, adminName, workEmail, password, jobTitle, contactPhone,
        employeeCount, caLocations, trainingNeed, planVersion, defaultLocale,
    } = req.body || {};

    const weak = validatePasswordStrength(password);
    if (weak) return res.status(400).json({ message: weak });

    try {
        const normalizedEmail = String(workEmail).toLowerCase();

        const [existingEmail] = await db.select({ id: users.id }).from(users).where(eq(users.email, normalizedEmail)).limit(1);
        if (existingEmail) {
            return res.status(409).json({ message: 'An account with this work email already exists' });
        }
        const [existingOrg] = await db.select({ id: organizations.id }).from(organizations).where(eq(organizations.workEmail, normalizedEmail)).limit(1);
        if (existingOrg) {
            return res.status(409).json({ message: 'This company has already requested team access' });
        }

        const ownerPasswordHash = await hashPassword(password);

        const result = await db.transaction(async (tx) => {
            const [organization] = await tx.insert(organizations).values({
                name: organizationName,
                adminName,
                workEmail: normalizedEmail,
                jobTitle: jobTitle || null,
                employeeCount: Number(employeeCount) || 0,
                caLocations: Array.isArray(caLocations) ? caLocations : [],
                trainingNeed: trainingNeed || null,
                planVersion: planVersion || 'SB553_2026',
                renewalMonths: 12,
                status: 'REQUESTED',
                defaultLocale: defaultLocale || 'en',
            }).returning();

            const [owner] = await tx.insert(users).values({
                fullName: adminName,
                email: normalizedEmail,
                password: ownerPasswordHash,
                employeeId: generateEmployeeId(),
                jobTitle: jobTitle || null,
                role: 'EMPLOYEE',
                accountType: 'CORPORATE',
                organizationId: organization.id,
                memberRole: 'OWNER',
                locale: defaultLocale || 'en',
                isActive: true,
            }).returning();

            await tx.insert(organizationMembers).values({
                organizationId: organization.id,
                userId: owner.id,
                memberRole: 'OWNER',
                status: 'ACTIVE',
                joinedAt: new Date(),
            });

            return { organization, owner };
        });

        return res.status(201).json({
            user: toPublicUser(result.owner),
            organization: {
                id: result.organization.id,
                name: result.organization.name,
                status: result.organization.status,
                planVersion: result.organization.planVersion,
            },
            ...issueTokens(result.owner),
        });
    } catch (error) {
        console.error('Corporate registration error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * One shared sign-in. Accepts email (preferred) or employee ID.
 *
 * Password comparison is bcrypt-only. The previous build also accepted a
 * password equal to the stored value, which made the stored hash itself a
 * working credential — a database leak became direct account takeover.
 */
export const login = async (req: Request, res: Response) => {
    const rawIdentifier = typeof req.body?.identifier === 'string' ? req.body.identifier.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!rawIdentifier || !password) {
        return res.status(400).json({ message: 'Email and password are required' });
    }

    try {
        const isEmail = rawIdentifier.includes('@');
        const identifier = isEmail ? rawIdentifier.toLowerCase() : rawIdentifier;
        const [user] = isEmail
            ? await db.select().from(users).where(eq(users.email, identifier)).limit(1)
            : await db.select().from(users).where(eq(users.employeeId, identifier)).limit(1);

        // Same response and roughly the same cost whether or not the account
        // exists, so this endpoint cannot be used to enumerate employees.
        if (!user) {
            await hashPassword(password);
            return res.status(401).json({ message: 'Invalid email or password' });
        }

        if (!(await comparePassword(password, user.password))) {
            return res.status(401).json({ message: 'Invalid email or password' });
        }

        if (!user.isActive) {
            return res.status(403).json({ message: 'Account is deactivated' });
        }

        await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));

        let organization = null;
        if (user.organizationId) {
            const [org] = await db.select({
                id: organizations.id, name: organizations.name, status: organizations.status,
                planVersion: organizations.planVersion, seatsPurchased: organizations.seatsPurchased,
            }).from(organizations).where(eq(organizations.id, user.organizationId)).limit(1);
            organization = org ?? null;
        }

        res.json({ user: toPublicUser(user), organization, ...issueTokens(user) });
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/** Exchanges a refresh token for a new access token. */
export const refresh = async (req: Request, res: Response) => {
    const token = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : '';
    if (!token) return res.status(400).json({ message: 'A refresh token is required' });

    try {
        const decoded = verifyRefreshToken(token);
        if (decoded.typ && decoded.typ !== 'refresh') {
            return res.status(401).json({ message: 'Invalid token type' });
        }

        const [user] = await db.select().from(users).where(eq(users.id, decoded.id)).limit(1);
        if (!user || !user.isActive) return res.status(401).json({ message: 'Session is no longer valid' });

        res.json({ user: toPublicUser(user), ...issueTokens(user) });
    } catch {
        res.status(401).json({ message: 'Invalid or expired refresh token' });
    }
};

/** Details of a pending invite, so the acceptance page can greet the person. */
export const inspectInvite = async (req: Request, res: Response) => {
    const token = String(req.params.token || '');
    try {
        const [invite] = await db.select({
            id: invites.id, status: invites.status, expiresAt: invites.expiresAt,
            email: invites.email, memberRole: invites.memberRole,
            organizationName: organizations.name, fullName: users.fullName,
        })
            .from(invites)
            .innerJoin(organizations, eq(invites.organizationId, organizations.id))
            .innerJoin(users, eq(invites.userId, users.id))
            .where(eq(invites.tokenHash, hashToken(token)))
            .limit(1);

        if (!invite) return res.status(404).json({ message: 'This invitation link is not valid.' });
        if (invite.status !== 'PENDING') return res.status(410).json({ message: 'This invitation has already been used.' });
        if (invite.expiresAt < new Date()) return res.status(410).json({ message: 'This invitation has expired. Ask your administrator to resend it.' });

        res.json({
            fullName: invite.fullName,
            email: invite.email,
            memberRole: invite.memberRole,
            organizationName: invite.organizationName,
        });
    } catch (error) {
        console.error('Inspect invite error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/** Consumes a single-use invite and sets the employee's own password. */
export const acceptInvite = async (req: Request, res: Response) => {
    const { token, password } = req.body || {};

    const weak = validatePasswordStrength(password);
    if (weak) return res.status(400).json({ message: weak });

    try {
        const tokenHash = hashToken(String(token));
        const [invite] = await db.select().from(invites).where(eq(invites.tokenHash, tokenHash)).limit(1);

        if (!invite) return res.status(404).json({ message: 'This invitation link is not valid.' });
        if (invite.status !== 'PENDING') return res.status(410).json({ message: 'This invitation has already been used.' });
        if (invite.expiresAt < new Date()) {
            await db.update(invites).set({ status: 'EXPIRED' }).where(eq(invites.id, invite.id));
            return res.status(410).json({ message: 'This invitation has expired. Ask your administrator to resend it.' });
        }

        const passwordHash = await hashPassword(password);

        const user = await db.transaction(async (tx) => {
            const [updated] = await tx.update(users).set({
                password: passwordHash,
                mustChangePassword: false,
                isActive: true,
            }).where(eq(users.id, invite.userId)).returning();

            await tx.update(invites)
                .set({ status: 'ACCEPTED', acceptedAt: new Date() })
                .where(eq(invites.id, invite.id));

            await tx.update(organizationMembers)
                .set({ status: 'ACTIVE', joinedAt: new Date() })
                .where(and(
                    eq(organizationMembers.organizationId, invite.organizationId),
                    eq(organizationMembers.userId, invite.userId),
                ));

            return updated;
        });

        res.json({ user: toPublicUser(user), ...issueTokens(user) });
    } catch (error) {
        console.error('Accept invite error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * Starts a password reset. Always answers the same way, so the endpoint cannot
 * confirm whether an address is registered.
 */
export const requestPasswordReset = async (req: Request, res: Response) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.toLowerCase().trim() : '';
    const generic = { message: 'If that address has an account, a reset link is on its way.' };
    if (!email) return res.json(generic);

    try {
        const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
        if (!user) return res.json(generic);

        const { token, tokenHash } = createSingleUseToken();
        await db.insert(passwordResets).values({
            userId: user.id,
            tokenHash,
            expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MINUTES * 60_000),
        });

        const message = passwordResetEmail({
            fullName: user.fullName,
            url: `${FRONTEND_URL}/reset-password?token=${token}`,
            minutes: PASSWORD_RESET_TTL_MINUTES,
        });
        await sendMail({ ...message, to: user.email! });

        res.json(generic);
    } catch (error) {
        console.error('Password reset request error:', error);
        res.json(generic);
    }
};

/**
 * Confirms an address from the emailed link.
 *
 * Public by design: the token is the credential, and the person clicking it
 * may not be signed in on the device that opened their mail.
 */
export const verifyEmail = async (req: Request, res: Response) => {
    const token = typeof req.body?.token === 'string' ? req.body.token : '';
    if (!token) return res.status(400).json({ message: 'This confirmation link is not valid.' });

    try {
        const [record] = await db.select().from(emailVerifications)
            .where(eq(emailVerifications.tokenHash, hashToken(token))).limit(1);

        if (!record || record.usedAt || record.expiresAt.getTime() < Date.now()) {
            return res.status(400).json({ message: 'This confirmation link has already been used or has expired.' });
        }

        await db.transaction(async (tx) => {
            await tx.update(emailVerifications).set({ usedAt: new Date() }).where(eq(emailVerifications.id, record.id));
            await tx.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, record.userId));
        });

        return res.json({ message: 'Your email address is confirmed.' });
    } catch (error) {
        console.error('Email verification error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

/** Reissues a confirmation link for the signed-in account. */
export const resendEmailVerification = async (req: Request, res: Response) => {
    const actor = (req as any).actor ?? (req as any).user;
    const done = { message: 'If that address still needs confirming, a new link is on its way.' };

    try {
        const [user] = await db.select().from(users).where(eq(users.id, actor.id)).limit(1);
        if (!user || !user.email || user.emailVerifiedAt) return res.json(done);

        await sendEmailVerification(user);
        return res.json(done);
    } catch (error) {
        console.error('Resend verification error:', error);
        return res.json(done);
    }
};

/** Completes a password reset using a single-use token. */
export const resetPassword = async (req: Request, res: Response) => {
    const { token, password } = req.body || {};

    const weak = validatePasswordStrength(password);
    if (weak) return res.status(400).json({ message: weak });

    try {
        const [reset] = await db.select().from(passwordResets)
            .where(eq(passwordResets.tokenHash, hashToken(String(token)))).limit(1);

        if (!reset || reset.usedAt || reset.expiresAt < new Date()) {
            return res.status(410).json({ message: 'This reset link is no longer valid. Request a new one.' });
        }

        const passwordHash = await hashPassword(password);

        const user = await db.transaction(async (tx) => {
            const [updated] = await tx.update(users).set({
                password: passwordHash,
                mustChangePassword: false,
            }).where(eq(users.id, reset.userId)).returning();
            await tx.update(passwordResets).set({ usedAt: new Date() }).where(eq(passwordResets.id, reset.id));
            return updated;
        });

        res.json({ user: toPublicUser(user), ...issueTokens(user) });
    } catch (error) {
        console.error('Reset password error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

/** Changes the password of the signed-in account. */
export const changePassword = async (req: AuthRequest, res: Response) => {
    const { currentPassword, newPassword } = req.body || {};
    const actorId = req.user?.id;
    if (!actorId) return res.status(401).json({ message: 'Unauthorized' });

    const weak = validatePasswordStrength(newPassword);
    if (weak) return res.status(400).json({ message: weak });

    try {
        const [user] = await db.select().from(users).where(eq(users.id, actorId)).limit(1);
        if (!user) return res.status(404).json({ message: 'Account not found' });

        // An invited account has a placeholder credential it was never told, so
        // it sets the first password without proving the old one.
        if (!user.mustChangePassword) {
            if (!currentPassword || !(await comparePassword(currentPassword, user.password))) {
                return res.status(401).json({ message: 'Your current password is incorrect.' });
            }
        }

        await db.update(users).set({
            password: await hashPassword(newPassword),
            mustChangePassword: false,
        }).where(eq(users.id, actorId));

        await recordAudit(req, { action: 'password.changed', entityType: 'user', entityId: actorId });
        res.json({ message: 'Password updated.' });
    } catch (error) {
        console.error('Change password error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

export const getMe = async (req: AuthRequest, res: Response) => {
    try {
        const actorId = req.user?.id;
        if (!actorId) return res.status(401).json({ message: 'Unauthorized' });

        const [user] = await db.select().from(users).where(eq(users.id, actorId)).limit(1);
        if (!user) return res.status(404).json({ message: 'User not found' });

        let organization = null;
        if (user.organizationId) {
            const [org] = await db.select().from(organizations).where(eq(organizations.id, user.organizationId)).limit(1);
            if (org) {
                organization = {
                    id: org.id,
                    name: org.name,
                    status: org.status,
                    planVersion: org.planVersion,
                    renewalMonths: org.renewalMonths,
                    seatsPurchased: org.seatsPurchased,
                    defaultLocale: org.defaultLocale,
                };
            }
        }

        res.json({ ...toPublicUser(user), organization });
    } catch (error) {
        console.error('getMe error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};


/**
 * POST /api/auth/firebase/session
 *
 * Hands the browser a one-time token so it can ask Google to send this
 * account's confirmation message. Only the client SDK triggers delivery —
 * the Admin SDK generates a link but will not send it, which would leave us
 * needing the SMTP domain we do not yet have.
 *
 * Accounts without an address (employee-ID logins, most of the roster) have
 * nothing to confirm and are told so rather than given a token.
 */
export const firebaseMailSession = async (req: Request, res: Response) => {
    const actor = (req as any).actor ?? (req as any).user;

    if (!firebaseEnabled()) {
        return res.status(503).json({ message: 'Firebase delivery is not configured.' });
    }

    try {
        const [user] = await db.select().from(users).where(eq(users.id, actor.id)).limit(1);
        if (!user?.email) {
            return res.status(400).json({ message: 'This account has no email address to confirm.' });
        }
        if (user.emailVerifiedAt) {
            return res.json({ alreadyVerified: true });
        }

        await ensureFirebaseUser(user.id, user.email, user.fullName ?? undefined);
        const token = await mintCustomToken(user.id);

        return res.json({ token, email: user.email });
    } catch (error) {
        console.error('Firebase mail session error:', error);
        return res.status(500).json({ message: 'Could not start email confirmation.' });
    }
};

/**
 * POST /api/auth/firebase/confirm
 *
 * Copies a confirmation Google has recorded into Verge's own record.
 *
 * The browser is not believed: it reports that the user came back, and this
 * asks Firebase directly. Verge's `email_verified_at` is what gates the
 * product, so it is only ever written from an authoritative answer.
 */
export const firebaseConfirmEmail = async (req: Request, res: Response) => {
    const actor = (req as any).actor ?? (req as any).user;

    if (!firebaseEnabled()) {
        return res.status(503).json({ message: 'Firebase delivery is not configured.' });
    }

    try {
        const [user] = await db.select().from(users).where(eq(users.id, actor.id)).limit(1);
        if (!user) return res.status(404).json({ message: 'Account not found.' });
        if (user.emailVerifiedAt) return res.json({ verified: true });

        if (!(await isEmailVerifiedInFirebase(user.id))) {
            return res.json({ verified: false });
        }

        await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, user.id));
        return res.json({ verified: true });
    } catch (error) {
        console.error('Firebase confirm error:', error);
        return res.status(500).json({ message: 'Could not confirm this address.' });
    }
};
