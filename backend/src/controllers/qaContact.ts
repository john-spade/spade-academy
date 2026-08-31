import { db } from '../db/index.js';
import { qaContacts, users, organizationMembers } from '../db/schema.js';
import { and, eq, desc, asc, isNull } from 'drizzle-orm';
import type { Response } from 'express';
import type { AuthRequest } from '../middleware/auth.js';
import { tenantScope } from '../middleware/auth.js';
import { recordAudit } from '../services/audit.js';

/**
 * The organization's designated Q&A contacts.
 *
 * Exported because several places need to know whether an employer has made
 * this appointment at all: the roster warns before inviting, and the learner's
 * Q&A step has to show a real person rather than an empty panel.
 */
export const activeContacts = (organizationId: string) =>
    db.select().from(qaContacts)
        .where(and(eq(qaContacts.organizationId, organizationId), eq(qaContacts.isActive, true)))
        .orderBy(desc(qaContacts.isPrimary), asc(qaContacts.createdAt));

/**
 * Spade Security, standing in as the training provider.
 *
 * Used only where there is no employer: a personal learner has no written
 * plan in Verge, so there is nobody else who could answer. Spade speaks to
 * the course and the law, never to a particular employer's plan.
 */
export const platformContacts = () =>
    db.select().from(qaContacts)
        .where(and(isNull(qaContacts.organizationId), eq(qaContacts.isActive, true)))
        .orderBy(desc(qaContacts.isPrimary), asc(qaContacts.createdAt));

/**
 * Who a new question goes to: the primary, or the first backup.
 *
 * An employer's own designated person always wins. Verge never answers on an
 * employer's behalf — it has not seen their plan, and SB 553 asks for someone
 * knowledgeable about *that* plan specifically.
 */
export const resolveResponder = async (organizationId: string | null) => {
    if (organizationId) {
        const contacts = await activeContacts(organizationId);
        return contacts[0] ? { ...contacts[0], scope: 'EMPLOYER' as const } : null;
    }
    const fallback = await platformContacts();
    return fallback[0] ? { ...fallback[0], scope: 'PLATFORM' as const } : null;
};

/** GET /api/qa-contacts */
export const listQaContacts = async (req: AuthRequest, res: Response) => {
    const { organizationId } = tenantScope(req);
    if (!organizationId) return res.status(404).json({ message: 'No organization for this account' });

    try {
        const contacts = await activeContacts(organizationId);
        return res.json({
            contacts,
            // Drives the setup warning wherever it needs to appear.
            isConfigured: contacts.length > 0,
            hasBackup: contacts.length > 1,
        });
    } catch (error) {
        console.error('List Q&A contacts error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

/** POST /api/qa-contacts */
export const createQaContact = async (req: AuthRequest, res: Response) => {
    const { organizationId } = tenantScope(req);
    if (!organizationId) return res.status(404).json({ message: 'No organization for this account' });

    const { fullName, jobTitle, email, phoneNumber, department, isPrimary } = req.body || {};
    const wantsPrimary = isPrimary !== false;

    try {
        const existing = await activeContacts(organizationId);

        // Exactly one primary. Naming a new one demotes the old rather than
        // leaving two people each assuming the other is answering.
        if (wantsPrimary && existing.length > 0) {
            await db.update(qaContacts).set({ isPrimary: false, updatedAt: new Date() })
                .where(and(eq(qaContacts.organizationId, organizationId), eq(qaContacts.isPrimary, true)));
        }

        // Link to an account if this person already has one here, so they can
        // answer in the product instead of only by email.
        const normalizedEmail = String(email).toLowerCase().trim();
        const [member] = await db.select({ id: users.id })
            .from(users)
            .innerJoin(organizationMembers, eq(organizationMembers.userId, users.id))
            .where(and(
                eq(users.email, normalizedEmail),
                eq(organizationMembers.organizationId, organizationId),
            )).limit(1);

        const [contact] = await db.insert(qaContacts).values({
            organizationId,
            userId: member?.id ?? null,
            fullName: String(fullName).trim(),
            jobTitle: String(jobTitle).trim(),
            email: normalizedEmail,
            phoneNumber: phoneNumber ? String(phoneNumber).trim() : null,
            department: department ? String(department).trim() : null,
            isPrimary: wantsPrimary || existing.length === 0,
        }).returning();

        await recordAudit(req, {
            action: 'qa.contact.designated', entityType: 'organization', entityId: organizationId,
            detail: { contactId: contact.id, isPrimary: contact.isPrimary, linkedAccount: Boolean(member) },
        });

        return res.status(201).json({
            contact,
            linkedAccount: Boolean(member),
            message: member
                ? 'Contact designated. They can answer questions inside Verge.'
                : 'Contact designated. They will receive questions by email; invite them to Verge to answer in the product.',
        });
    } catch (error) {
        console.error('Create Q&A contact error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

/** PATCH /api/qa-contacts/:id */
export const updateQaContact = async (req: AuthRequest, res: Response) => {
    const { organizationId } = tenantScope(req);
    if (!organizationId) return res.status(404).json({ message: 'No organization for this account' });

    const id = req.params.id as string;
    const { fullName, jobTitle, email, phoneNumber, department, isPrimary, isActive } = req.body || {};

    try {
        const update: Record<string, unknown> = { updatedAt: new Date() };
        if (fullName !== undefined) update.fullName = String(fullName).trim();
        if (jobTitle !== undefined) update.jobTitle = String(jobTitle).trim();
        if (email !== undefined) update.email = String(email).toLowerCase().trim();
        if (phoneNumber !== undefined) update.phoneNumber = phoneNumber ? String(phoneNumber).trim() : null;
        if (department !== undefined) update.department = department ? String(department).trim() : null;
        if (isActive !== undefined) update.isActive = Boolean(isActive);

        if (isPrimary === true) {
            await db.update(qaContacts).set({ isPrimary: false, updatedAt: new Date() })
                .where(and(eq(qaContacts.organizationId, organizationId), eq(qaContacts.isPrimary, true)));
            update.isPrimary = true;
        }

        const [contact] = await db.update(qaContacts).set(update)
            .where(and(eq(qaContacts.id, id), eq(qaContacts.organizationId, organizationId)))
            .returning();

        if (!contact) return res.status(404).json({ message: 'Contact not found' });

        // Standing down the last active contact leaves learners unable to clear
        // the interactivity gate, so say so rather than failing quietly later.
        const remaining = await activeContacts(organizationId);
        await recordAudit(req, {
            action: 'qa.contact.updated', entityType: 'organization', entityId: organizationId,
            detail: { contactId: id },
        });

        return res.json({
            contact,
            warning: remaining.length === 0
                ? 'You now have no active Q&A contact. Employees cannot complete SB 553 training until one is designated.'
                : null,
        });
    } catch (error) {
        console.error('Update Q&A contact error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * GET /api/qa-contacts/mine
 *
 * What a learner is shown at the Q&A step. Deliberately not the full record:
 * the person's name, role and how to reach them, which is what the statute
 * requires be available to them.
 */
export const myQaContacts = async (req: AuthRequest, res: Response) => {
    const actor = req.user;
    if (!actor?.organizationId) {
        return res.json({ contacts: [], isConfigured: false });
    }

    try {
        const contacts = await activeContacts(actor.organizationId);
        return res.json({
            isConfigured: contacts.length > 0,
            contacts: contacts.map((c) => ({
                fullName: c.fullName,
                jobTitle: c.jobTitle,
                email: c.email,
                phoneNumber: c.phoneNumber,
                department: c.department,
                isPrimary: c.isPrimary,
            })),
        });
    } catch (error) {
        console.error('My Q&A contacts error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};


/**
 * GET /api/qa-contacts/platform — Verge staff only.
 *
 * The Spade Security contact personal learners are shown. Deliberately staff
 * managed: it speaks for the training provider, not for any customer.
 */
export const listPlatformContacts = async (_req: AuthRequest, res: Response) => {
    try {
        const contacts = await platformContacts();
        return res.json({
            contacts,
            isConfigured: contacts.length > 0,
            // Personal learners cannot clear the interactivity gate on a
            // PLAN_CONTACT course while this is empty, so it is a setup error
            // worth surfacing rather than a preference.
            warning: contacts.length === 0
                ? 'No provider contact is set. Personal learners have nobody to ask.'
                : null,
        });
    } catch (error) {
        console.error('List platform contacts error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

/** POST /api/qa-contacts/platform — Verge staff only. */
export const createPlatformContact = async (req: AuthRequest, res: Response) => {
    const { fullName, jobTitle, email, phoneNumber, department, isPrimary } = req.body || {};

    if (!fullName || !jobTitle || !email) {
        return res.status(400).json({ message: 'Name, job title and email are required.' });
    }

    const wantsPrimary = isPrimary !== false;

    try {
        const existing = await platformContacts();

        // Exactly one primary, so a learner is never shown two people each
        // assuming the other is answering.
        if (wantsPrimary && existing.length > 0) {
            await db.update(qaContacts).set({ isPrimary: false, updatedAt: new Date() })
                .where(and(isNull(qaContacts.organizationId), eq(qaContacts.isPrimary, true)));
        }

        const normalizedEmail = String(email).toLowerCase().trim();
        const [staffAccount] = await db.select({ id: users.id }).from(users)
            .where(and(eq(users.email, normalizedEmail), eq(users.role, 'ADMIN'))).limit(1);

        const [contact] = await db.insert(qaContacts).values({
            organizationId: null,
            userId: staffAccount?.id ?? null,
            fullName: String(fullName).trim(),
            jobTitle: String(jobTitle).trim(),
            email: normalizedEmail,
            phoneNumber: phoneNumber ? String(phoneNumber).trim() : null,
            department: department ? String(department).trim() : null,
            isPrimary: wantsPrimary || existing.length === 0,
        }).returning();

        await recordAudit(req, {
            action: 'qa.platform_contact.designated', entityType: 'platform', entityId: contact.id,
            detail: { isPrimary: contact.isPrimary },
        });

        return res.status(201).json({ contact });
    } catch (error) {
        console.error('Create platform contact error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

/** PATCH /api/qa-contacts/platform/:id — Verge staff only. */
export const updatePlatformContact = async (req: AuthRequest, res: Response) => {
    const id = req.params.id as string;
    const { fullName, jobTitle, email, phoneNumber, department, isPrimary, isActive } = req.body || {};

    try {
        const update: Record<string, unknown> = { updatedAt: new Date() };
        if (fullName !== undefined) update.fullName = String(fullName).trim();
        if (jobTitle !== undefined) update.jobTitle = String(jobTitle).trim();
        if (email !== undefined) update.email = String(email).toLowerCase().trim();
        if (phoneNumber !== undefined) update.phoneNumber = phoneNumber ? String(phoneNumber).trim() : null;
        if (department !== undefined) update.department = department ? String(department).trim() : null;
        if (isActive !== undefined) update.isActive = Boolean(isActive);

        if (isPrimary === true) {
            await db.update(qaContacts).set({ isPrimary: false, updatedAt: new Date() })
                .where(and(isNull(qaContacts.organizationId), eq(qaContacts.isPrimary, true)));
            update.isPrimary = true;
        }

        const [contact] = await db.update(qaContacts).set(update)
            .where(and(eq(qaContacts.id, id), isNull(qaContacts.organizationId)))
            .returning();

        if (!contact) return res.status(404).json({ message: 'Contact not found' });

        const remaining = await platformContacts();
        return res.json({
            contact,
            warning: remaining.length === 0
                ? 'No provider contact is active. Personal learners have nobody to ask.'
                : null,
        });
    } catch (error) {
        console.error('Update platform contact error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};
