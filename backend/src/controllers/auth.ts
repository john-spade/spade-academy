import type { Request, Response } from 'express';
import { db } from '../db/index.js';
import { users, organizations, organizationMembers } from '../db/schema.js';
import { eq, or } from 'drizzle-orm';
import { comparePassword, generateAccessToken, generateRefreshToken, hashPassword } from '../utils/auth.js';

// Short unique human-readable identifier for accounts that do not come from an
// employer roster (personal learners and corporate owners).
const generateEmployeeId = () => {
    const suffix = Math.random().toString(36).slice(2, 8).toUpperCase();
    return `VX-${suffix}`;
};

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
    isActive: user.isActive,
});

const issueTokens = (user: any) => {
    const payload = { id: user.id, role: user.role };
    const accessToken = generateAccessToken(payload);
    const refreshToken = generateRefreshToken(payload);
    return { accessToken, refreshToken };
};

/**
 * PERSONAL onboarding: fast, self-service.
 * Name, email, password -> optional training path -> enroll -> personal dashboard.
 */
export const registerPersonal = async (req: Request, res: Response) => {
    const { fullName, email, password, jobTitle } = req.body || {};

    if (!fullName || !email || !password) {
        return res.status(400).json({ message: 'Name, email, and password are required' });
    }

    try {
        const [existing] = await db.select().from(users).where(eq(users.email, email.toLowerCase())).limit(1);
        if (existing) {
            return res.status(400).json({ message: 'An account with this email already exists' });
        }

        const hashedPassword = await hashPassword(password);
        const [user] = await db.insert(users).values({
            fullName,
            email: email.toLowerCase(),
            password: hashedPassword,
            employeeId: generateEmployeeId(),
            jobTitle: jobTitle || null,
            role: 'GUARD',
            accountType: 'PERSONAL',
            isActive: true,
        }).returning();

        const tokens = issueTokens(user);
        return res.status(201).json({ user: toPublicUser(user), ...tokens });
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
        organizationName,
        adminName,
        workEmail,
        password,
        jobTitle,
        employeeCount,
        caLocations,
        trainingNeed,
        planVersion,
    } = req.body || {};

    if (!organizationName || !adminName || !workEmail || !password) {
        return res.status(400).json({ message: 'Organization name, administrator name, work email, and password are required' });
    }

    try {
        const normalizedEmail = workEmail.toLowerCase();

        const [existingEmail] = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);
        if (existingEmail) {
            return res.status(400).json({ message: 'An account with this work email already exists' });
        }
        const [existingOrg] = await db.select().from(organizations).where(eq(organizations.workEmail, normalizedEmail)).limit(1);
        if (existingOrg) {
            return res.status(400).json({ message: 'This company has already requested team access' });
        }

        const [organization] = await db.insert(organizations).values({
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
            billingEmail: null,
        }).returning();

        const hashedPassword = await hashPassword(password);
        const [owner] = await db.insert(users).values({
            fullName: adminName,
            email: normalizedEmail,
            password: hashedPassword,
            employeeId: generateEmployeeId(),
            jobTitle: jobTitle || null,
            role: 'GUARD',
            accountType: 'CORPORATE',
            organizationId: organization.id,
            memberRole: 'OWNER',
            isActive: true,
        }).returning();

        await db.insert(organizationMembers).values({
            organizationId: organization.id,
            userId: owner.id,
            memberRole: 'OWNER',
            status: 'ACTIVE',
        });

        const tokens = issueTokens(owner);
        return res.status(201).json({
            user: toPublicUser(owner),
            organization: {
                id: organization.id,
                name: organization.name,
                status: organization.status,
                planVersion: organization.planVersion,
            },
            ...tokens,
        });
    } catch (error) {
        console.error('Corporate registration error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * One shared sign-in. Accepts email (preferred) or employee ID and routes the
 * user to the correct dashboard by role / membership.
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

        if (!user) {
            return res.status(401).json({ message: 'Invalid email or password' });
        }

        const isMatch = await comparePassword(password, user.password);

        // Fallback for dev environment accounts created with plaintext passwords
        if (!isMatch && password !== user.password) {
            return res.status(401).json({ message: 'Invalid email or password' });
        }

        if (!user.isActive) {
            return res.status(403).json({ message: 'Account is deactivated' });
        }

        const tokens = issueTokens(user);
        res.json({ user: toPublicUser(user), ...tokens });
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

export const getMe = async (req: any, res: Response) => {
    try {
        const [user] = await db.select().from(users).where(eq(users.id, req.user.id)).limit(1);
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
                };
            }
        }

        res.json({ ...toPublicUser(user), organization });
    } catch (error) {
        console.error('getMe error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};
