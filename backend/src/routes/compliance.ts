import { Router } from 'express';
import { answerCompanyQuestion, askCompanyQuestion, getCourseCompliance, getTrainingRecords } from '../controllers/compliance.js';
import { authMiddleware, roleMiddleware } from '../middleware/auth.js';

const router = Router();
router.get('/records', authMiddleware, roleMiddleware(['ADMIN', 'GUARD']), getTrainingRecords);
router.get('/courses/:courseId', authMiddleware, roleMiddleware(['ADMIN', 'GUARD']), getCourseCompliance);
router.post('/courses/:courseId/questions', authMiddleware, roleMiddleware(['GUARD']), askCompanyQuestion);
router.post('/questions/:questionId/answer', authMiddleware, roleMiddleware(['ADMIN']), answerCompanyQuestion);
export default router;
