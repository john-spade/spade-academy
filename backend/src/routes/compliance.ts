import { Router } from 'express';
import {
    answerCompanyQuestion, askCompanyQuestion, getCourseCompliance,
    getTrainingRecords, exportTrainingRecords, complianceHealth,
    openQuestionQueue, recordInteractionOffer,
} from '../controllers/compliance.js';
import { authMiddleware, requirePasswordSet, requireMemberRole } from '../middleware/auth.js';
import { heavyLimiter } from '../middleware/rateLimit.js';

const router = Router();
router.use(authMiddleware, requirePasswordSet);

router.get('/records', getTrainingRecords);
router.get('/records/export', heavyLimiter, exportTrainingRecords);
router.get('/health', requireMemberRole(['OWNER', 'ADMIN', 'MANAGER']), complianceHealth);
router.get('/questions', requireMemberRole(['OWNER', 'ADMIN', 'MANAGER', 'KNOWLEDGEABLE_CONTACT']), openQuestionQueue);

router.get('/courses/:courseId', getCourseCompliance);
router.post('/courses/:courseId/questions', askCompanyQuestion);
router.post('/courses/:courseId/interaction-offer', recordInteractionOffer);
router.post('/questions/:questionId/answer', answerCompanyQuestion);

export default router;
