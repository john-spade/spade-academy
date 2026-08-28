import { Router } from 'express';
import { getMyQuizAttempts, getQuizAttemptDetails } from '../controllers/quiz.js';
import { authMiddleware, requirePasswordSet } from '../middleware/auth.js';

const router = Router();
router.use(authMiddleware, requirePasswordSet);

router.get('/attempts', getMyQuizAttempts);
router.get('/attempts/:attemptId', getQuizAttemptDetails);

export default router;
