import { Router } from 'express';
import { getNotifications, markAsRead } from '../controllers/notification.js';
import { authMiddleware, requirePasswordSet } from '../middleware/auth.js';

const router = Router();
router.use(authMiddleware, requirePasswordSet);

router.get('/', getNotifications);
router.post('/mark-read', markAsRead);

export default router;
