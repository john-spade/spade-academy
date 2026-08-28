import { Router } from 'express';
import { enrollInCourse, myEnrollments, publishedCourses } from '../controllers/enrollment.js';
import { authMiddleware } from '../middleware/auth.js';

const router = Router();

// Public catalog (no auth) for the signup step 2 "pick a training path"
router.get('/courses/published', publishedCourses);

router.use(authMiddleware);
router.post('/', enrollInCourse);
router.get('/me', myEnrollments);

export default router;
