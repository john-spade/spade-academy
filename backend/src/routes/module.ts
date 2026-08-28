import { Router } from 'express';
import {
    getModulesByCourse, createModule, updateModule, deleteModule,
    getModuleQuiz, submitModuleQuiz, updateModuleQuiz,
    getLessonsByModule, createLesson, updateLesson, completeLesson,
} from '../controllers/module.js';
import { authMiddleware, requirePasswordSet, platformAdminOnly } from '../middleware/auth.js';

const router = Router({ mergeParams: true }); // mergeParams so courseId is visible
router.use(authMiddleware, requirePasswordSet);

router.get('/', getModulesByCourse);
router.post('/', platformAdminOnly, createModule);
router.put('/:id', platformAdminOnly, updateModule);
router.delete('/:id', platformAdminOnly, deleteModule);

router.get('/:id/quiz', getModuleQuiz);
router.post('/:id/quiz/submit', submitModuleQuiz);
router.put('/:id/quiz', platformAdminOnly, updateModuleQuiz);

router.get('/:moduleId/lessons', getLessonsByModule);
router.post('/:moduleId/lessons', platformAdminOnly, createLesson);
router.put('/:moduleId/lessons/:lessonId', platformAdminOnly, updateLesson);
router.post('/lessons/:lessonId/complete', completeLesson);

export default router;
