import { Router } from 'express';
import { getDashboardStats, getEmployeeDashboardStats, getCorporateDashboard } from '../controllers/dashboard.js';
import { authMiddleware, requirePasswordSet, platformAdminOnly, requireMemberRole } from '../middleware/auth.js';

const router = Router();
router.use(authMiddleware, requirePasswordSet);

// Verge staff overview.
router.get('/stats', platformAdminOnly, getDashboardStats);
// Personal dashboard: the signed-in employee's own training.
router.get('/me', getEmployeeDashboardStats);
// Corporate dashboard: the employer's workforce view.
router.get('/corporate', requireMemberRole(['OWNER', 'ADMIN', 'MANAGER']), getCorporateDashboard);

export default router;
