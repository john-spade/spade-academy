import { Router } from 'express';
import { z } from 'zod';
import {
    listPlanDocuments, publishPlanVersion, myPlanRequirement,
    acknowledgePlanVersion, acknowledgementReport, upsertCourseConfig,
} from '../controllers/plan.js';
import { authMiddleware, requirePasswordSet, requireMemberRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();
router.use(authMiddleware, requirePasswordSet);

// Employee-facing: what must be reviewed, and signing off on it.
router.get('/mine/requirement', myPlanRequirement);
router.post('/mine/acknowledge', validate(z.object({
    versionId: z.string().uuid('Select a plan version'),
    scrolledToEnd: z.boolean(),
    secondsOnDocument: z.coerce.number().int().min(0).max(86_400),
    typedFullName: z.string().trim().min(2).max(120),
})), acknowledgePlanVersion);

// Employer-facing: publishing versions and tracking sign-off.
router.get('/documents', requireMemberRole(['OWNER', 'ADMIN', 'MANAGER']), listPlanDocuments);
router.post('/documents/versions', requireMemberRole(['OWNER', 'ADMIN']), validate(z.object({
    documentId: z.string().uuid().optional(),
    kind: z.enum(['WVPP', 'EMERGENCY_PROCEDURES', 'REPORTING_POLICY', 'OTHER']).optional(),
    title: z.string().trim().min(2).max(200).optional(),
    versionLabel: z.string().trim().max(80).optional(),
    fileUrl: z.string().url().optional(),
    fileName: z.string().trim().max(260).optional(),
    fileSize: z.coerce.number().int().min(0).optional(),
    contentText: z.string().max(500_000).optional(),
})), publishPlanVersion);
router.get('/acknowledgements', requireMemberRole(['OWNER', 'ADMIN', 'MANAGER']), acknowledgementReport);

// Per-organization course customization.
router.put('/courses/:courseId/config', requireMemberRole(['OWNER', 'ADMIN']), validate(z.object({
    companyContactName: z.string().trim().max(160).optional(),
    companyContactTitle: z.string().trim().max(160).optional(),
    companyContactMethod: z.string().trim().max(300).optional(),
    evacuationRoutes: z.string().max(20_000).optional(),
    reportingProcedure: z.string().max(20_000).optional(),
    emergencyNumbers: z.string().max(5_000).optional(),
    siteNotes: z.string().max(20_000).optional(),
})), upsertCourseConfig);

export default router;
