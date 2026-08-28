import { Router } from 'express';
import { z } from 'zod';
import { enrollInCourse, myEnrollments, publishedCourses } from '../controllers/enrollment.js';
import { authMiddleware, requirePasswordSet } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();

// Public catalog for the signup step 2 "pick a training path".
router.get('/courses/published', publishedCourses);

router.use(authMiddleware, requirePasswordSet);
router.post('/', validate(z.object({ courseId: z.string().uuid('Choose a course') })), enrollInCourse);
router.get('/me', myEnrollments);

export default router;
