import { Router } from 'express';
import { z } from 'zod';
import { grantEntitlement, revokeEntitlement, myEntitlements } from '../controllers/entitlement.js';
import { authMiddleware, requirePasswordSet, platformAdminOnly } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();
router.use(authMiddleware, requirePasswordSet);

router.get('/me', myEntitlements);

// Staff-only while checkout is not wired up. A payment webhook will call the
// same controller once a provider is chosen.
router.post('/', platformAdminOnly, validate(z.object({
    userId: z.string().uuid(),
    courseId: z.string().uuid(),
    source: z.enum(['PURCHASE', 'GRANT', 'COMP']).optional(),
    amountUsdCents: z.coerce.number().int().min(0).max(1_000_000).optional(),
    reference: z.string().trim().max(200).optional(),
})), grantEntitlement);

router.delete('/:id', platformAdminOnly, revokeEntitlement);

export default router;
