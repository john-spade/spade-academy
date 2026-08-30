import { Router } from 'express';
import { z } from 'zod';
import {
    listSites, createSite, updateSite,
    listHazards, addHazard, updateHazard,
    mySiteHazards, acknowledgeSiteHazards,
} from '../controllers/site.js';
import { authMiddleware, requirePasswordSet, requireMemberRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();
router.use(authMiddleware, requirePasswordSet);

const siteTypes = z.enum([
    'OFFICE', 'WAREHOUSE', 'RETAIL', 'CONSTRUCTION', 'HEALTHCARE',
    'EDUCATION', 'FIELD', 'VEHICLE', 'OTHER',
]);

// A learner reads and signs off on the hazards at their own site. These come
// before the parameterised routes so "mine" is never read as a site id.
router.get('/mine/hazards', mySiteHazards);
router.post('/mine/hazards/acknowledge', validate(z.object({
    typedFullName: z.string().trim().min(2, 'Type your full name').max(120),
})), acknowledgeSiteHazards);

// Everything below manages the assessment, so it is restricted to the roles
// that are accountable for it.
const managers = requireMemberRole(['OWNER', 'ADMIN', 'MANAGER']);

router.get('/', managers, listSites);
router.post('/', managers, validate(z.object({
    name: z.string().trim().min(2, 'Name this site').max(160),
    address: z.string().trim().max(300).optional(),
    siteType: siteTypes.optional(),
})), createSite);

router.patch('/:id', managers, validate(z.object({
    name: z.string().trim().min(2).max(160).optional(),
    address: z.string().trim().max(300).optional(),
    siteType: siteTypes.optional(),
    isActive: z.boolean().optional(),
})), updateSite);

router.get('/:id/hazards', managers, listHazards);
router.post('/:id/hazards', managers, validate(z.object({
    hazardText: z.string().trim().min(3, 'Describe the hazard').max(2000),
    correctiveMeasure: z.string().trim().min(3, 'Describe how it is corrected').max(2000),
    type1CriminalIntent: z.boolean().optional(),
    type2CustomerClient: z.boolean().optional(),
    type3WorkerOnWorker: z.boolean().optional(),
    type4PersonalRelationship: z.boolean().optional(),
})), addHazard);

router.patch('/hazards/:hazardId', managers, validate(z.object({
    hazardText: z.string().trim().min(3).max(2000).optional(),
    correctiveMeasure: z.string().trim().min(3).max(2000).optional(),
    correctedAt: z.string().datetime().nullable().optional(),
    retire: z.boolean().optional(),
})), updateHazard);

export default router;
