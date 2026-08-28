import { Router } from 'express';
import { z } from 'zod';
import { updateVideoProgress, manualGenerateCertificate, getUserProgress } from '../controllers/progress.js';
import { authMiddleware, requirePasswordSet } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();
router.use(authMiddleware, requirePasswordSet);

router.post('/video-watched', validate(z.object({
    moduleId: z.string().uuid('A module is required'),
    lastPosition: z.coerce.number().min(0).max(86_400).optional(),
})), updateVideoProgress);
router.post('/generate-certificate', validate(z.object({
    courseId: z.string().uuid('A course is required'),
})), manualGenerateCertificate);
router.get('/my-progress', getUserProgress);

export default router;
