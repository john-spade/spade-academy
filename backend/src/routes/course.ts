import { Router } from 'express';
import { getCourses, createCourse, updateCourse, deleteCourse } from '../controllers/course.js';
import { authMiddleware, requirePasswordSet, platformAdminOnly } from '../middleware/auth.js';

const router = Router();
router.use(authMiddleware, requirePasswordSet);

router.get('/', getCourses);
router.post('/', platformAdminOnly, createCourse);
router.patch('/:id', platformAdminOnly, updateCourse);
router.delete('/:id', platformAdminOnly, deleteCourse);

export default router;
