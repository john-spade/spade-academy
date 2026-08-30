import crypto from 'crypto';
import { db } from '../db/index.js';
import { sites, siteHazards, siteHazardAcknowledgements, users } from '../db/schema.js';
import { and, eq, isNull, asc } from 'drizzle-orm';
import type { Response } from 'express';
import type { AuthRequest } from '../middleware/auth.js';
import { tenantScope } from '../middleware/auth.js';
import { recordAudit } from '../services/audit.js';

/**
 * Fingerprint of a site's live hazard set.
 *
 * An acknowledgement is stored against this rather than against individual
 * hazard rows. Add or correct a hazard and the fingerprint changes, so every
 * prior sign-off stops matching and the employer-specific gate reopens — the
 * statutory new-hazard retraining trigger falls out of the data model instead
 * of needing a separate job to notice.
 */
export const hazardSetHash = (
    hazards: Array<{ id: string; hazardText: string; correctiveMeasure: string }>,
) => {
    const canonical = hazards
        .map((h) => `${h.id}:${h.hazardText.trim()}:${h.correctiveMeasure.trim()}`)
        .sort()
        .join('|');
    return crypto.createHash('sha256').update(canonical).digest('hex');
};

/** Live hazards for a site: identified, not yet retired. */
const liveHazards = (siteId: string) =>
    db.select().from(siteHazards)
        .where(and(eq(siteHazards.siteId, siteId), isNull(siteHazards.retiredAt)))
        .orderBy(asc(siteHazards.createdAt));

/** GET /api/sites — every site in the caller's organization. */
export const listSites = async (req: AuthRequest, res: Response) => {
    const { organizationId } = tenantScope(req);
    if (!organizationId) return res.status(404).json({ message: 'No organization for this account' });

    try {
        const rows = await db.select().from(sites)
            .where(eq(sites.organizationId, organizationId))
            .orderBy(asc(sites.name));

        const withCounts = await Promise.all(rows.map(async (site) => {
            const hazards = await liveHazards(site.id);
            return { ...site, hazardCount: hazards.length };
        }));

        return res.json({ sites: withCounts });
    } catch (error) {
        console.error('List sites error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

/** POST /api/sites */
export const createSite = async (req: AuthRequest, res: Response) => {
    const { organizationId } = tenantScope(req);
    if (!organizationId) return res.status(404).json({ message: 'No organization for this account' });

    const { name, address, siteType } = req.body || {};

    try {
        const [site] = await db.insert(sites).values({
            organizationId,
            name: String(name).trim(),
            address: address ? String(address).trim() : null,
            siteType: siteType || 'OTHER',
        }).returning();

        await recordAudit(req, {
            action: 'site.created', entityType: 'site', entityId: site.id,
            detail: { name: site.name, siteType: site.siteType },
        });

        return res.status(201).json({ site });
    } catch (error) {
        console.error('Create site error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

/** PATCH /api/sites/:id */
export const updateSite = async (req: AuthRequest, res: Response) => {
    const { organizationId } = tenantScope(req);
    if (!organizationId) return res.status(404).json({ message: 'No organization for this account' });

    const id = req.params.id as string;
    const { name, address, siteType, isActive } = req.body || {};

    try {
        const update: Record<string, unknown> = {};
        if (name !== undefined) update.name = String(name).trim();
        if (address !== undefined) update.address = address ? String(address).trim() : null;
        if (siteType !== undefined) update.siteType = siteType;
        if (isActive !== undefined) update.isActive = Boolean(isActive);

        const [site] = await db.update(sites).set(update)
            .where(and(eq(sites.id, id), eq(sites.organizationId, organizationId)))
            .returning();

        if (!site) return res.status(404).json({ message: 'Site not found' });

        await recordAudit(req, { action: 'site.updated', entityType: 'site', entityId: id, detail: update });
        return res.json({ site });
    } catch (error) {
        console.error('Update site error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

/** GET /api/sites/:id/hazards */
export const listHazards = async (req: AuthRequest, res: Response) => {
    const { organizationId } = tenantScope(req);
    if (!organizationId) return res.status(404).json({ message: 'No organization for this account' });

    const siteId = req.params.id as string;

    try {
        const [site] = await db.select().from(sites)
            .where(and(eq(sites.id, siteId), eq(sites.organizationId, organizationId))).limit(1);
        if (!site) return res.status(404).json({ message: 'Site not found' });

        const hazards = await liveHazards(siteId);
        return res.json({ site, hazards, hazardSetHash: hazardSetHash(hazards) });
    } catch (error) {
        console.error('List hazards error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * POST /api/sites/:id/hazards
 *
 * Adding a hazard is a retraining trigger, so the response says plainly how
 * many people now need to acknowledge again rather than letting that surprise
 * an administrator later.
 */
export const addHazard = async (req: AuthRequest, res: Response) => {
    const { organizationId } = tenantScope(req);
    if (!organizationId) return res.status(404).json({ message: 'No organization for this account' });

    const siteId = req.params.id as string;
    const {
        hazardText, correctiveMeasure,
        type1CriminalIntent, type2CustomerClient,
        type3WorkerOnWorker, type4PersonalRelationship,
    } = req.body || {};

    try {
        const [site] = await db.select().from(sites)
            .where(and(eq(sites.id, siteId), eq(sites.organizationId, organizationId))).limit(1);
        if (!site) return res.status(404).json({ message: 'Site not found' });

        const [hazard] = await db.insert(siteHazards).values({
            siteId,
            organizationId,
            hazardText: String(hazardText).trim(),
            correctiveMeasure: String(correctiveMeasure).trim(),
            type1CriminalIntent: Boolean(type1CriminalIntent),
            type2CustomerClient: Boolean(type2CustomerClient),
            type3WorkerOnWorker: Boolean(type3WorkerOnWorker),
            type4PersonalRelationship: Boolean(type4PersonalRelationship),
            createdByUserId: req.user?.id ?? null,
        }).returning();

        const affected = await db.select({ id: users.id }).from(users)
            .where(and(eq(users.organizationId, organizationId), eq(users.siteId, siteId)));

        await recordAudit(req, {
            action: 'site.hazard.added', entityType: 'site', entityId: siteId,
            detail: { hazardId: hazard.id, affectedEmployees: affected.length },
        });

        return res.status(201).json({
            hazard,
            retrainingTriggered: affected.length,
            message: affected.length > 0
                ? `Added. ${affected.length} ${affected.length === 1 ? 'person' : 'people'} at this site must acknowledge the updated hazards before their training counts again.`
                : 'Added. No employees are assigned to this site yet.',
        });
    } catch (error) {
        console.error('Add hazard error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

/** PATCH /api/hazards/:hazardId — record a correction, or retire the hazard. */
export const updateHazard = async (req: AuthRequest, res: Response) => {
    const { organizationId } = tenantScope(req);
    if (!organizationId) return res.status(404).json({ message: 'No organization for this account' });

    const hazardId = req.params.hazardId as string;
    const { hazardText, correctiveMeasure, correctedAt, retire } = req.body || {};

    try {
        const update: Record<string, unknown> = {};
        if (hazardText !== undefined) update.hazardText = String(hazardText).trim();
        if (correctiveMeasure !== undefined) update.correctiveMeasure = String(correctiveMeasure).trim();
        if (correctedAt !== undefined) update.correctedAt = correctedAt ? new Date(correctedAt) : null;
        // Retiring never deletes: hazard identification, evaluation and
        // correction records are kept for five years.
        if (retire === true) update.retiredAt = new Date();

        const [hazard] = await db.update(siteHazards).set(update)
            .where(and(eq(siteHazards.id, hazardId), eq(siteHazards.organizationId, organizationId)))
            .returning();

        if (!hazard) return res.status(404).json({ message: 'Hazard not found' });

        await recordAudit(req, {
            action: retire === true ? 'site.hazard.retired' : 'site.hazard.updated',
            entityType: 'site', entityId: hazard.siteId, detail: { hazardId },
        });

        return res.json({ hazard });
    } catch (error) {
        console.error('Update hazard error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

/** GET /api/sites/mine/hazards — the hazards for the caller's own site. */
export const mySiteHazards = async (req: AuthRequest, res: Response) => {
    const actor = req.user;
    if (!actor?.organizationId) return res.status(404).json({ message: 'No organization for this account' });
    if (!actor.siteId) {
        return res.json({ site: null, hazards: [], hazardSetHash: null, acknowledged: false });
    }

    try {
        const [site] = await db.select().from(sites).where(eq(sites.id, actor.siteId)).limit(1);
        const hazards = await liveHazards(actor.siteId);
        const hash = hazardSetHash(hazards);

        const [ack] = await db.select({ acknowledgedAt: siteHazardAcknowledgements.acknowledgedAt })
            .from(siteHazardAcknowledgements)
            .where(and(
                eq(siteHazardAcknowledgements.userId, actor.id),
                eq(siteHazardAcknowledgements.siteId, actor.siteId),
                eq(siteHazardAcknowledgements.hazardSetHash, hash),
            )).limit(1);

        return res.json({
            site: site ?? null,
            hazards,
            hazardSetHash: hash,
            acknowledged: Boolean(ack),
            acknowledgedAt: ack?.acknowledgedAt ?? null,
        });
    } catch (error) {
        console.error('My site hazards error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

/** POST /api/sites/mine/hazards/acknowledge */
export const acknowledgeSiteHazards = async (req: AuthRequest, res: Response) => {
    const actor = req.user;
    if (!actor?.organizationId) return res.status(404).json({ message: 'No organization for this account' });
    if (!actor.siteId) return res.status(400).json({ message: 'You are not assigned to a site yet.' });

    const typedFullName = typeof req.body?.typedFullName === 'string' ? req.body.typedFullName.trim() : '';
    if (typedFullName.length < 2) {
        return res.status(400).json({ message: 'Type your full name to acknowledge these hazards.' });
    }

    try {
        const hazards = await liveHazards(actor.siteId);
        if (hazards.length === 0) {
            return res.status(400).json({ message: 'No hazards have been recorded for your site yet.' });
        }

        const hash = hazardSetHash(hazards);

        await db.insert(siteHazardAcknowledgements).values({
            userId: actor.id,
            siteId: actor.siteId,
            organizationId: actor.organizationId,
            hazardSetHash: hash,
            hazardCount: hazards.length,
            typedFullName,
            ipAddress: req.ip ?? null,
            userAgent: req.get('user-agent') ?? null,
        }).onConflictDoNothing();

        await recordAudit(req, {
            action: 'site.hazards.acknowledged', entityType: 'site', entityId: actor.siteId,
            detail: { hazardCount: hazards.length },
        });

        return res.status(201).json({ acknowledged: true, hazardCount: hazards.length });
    } catch (error) {
        console.error('Acknowledge hazards error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};
