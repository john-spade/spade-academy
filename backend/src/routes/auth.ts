import { Router } from 'express';
import { login, getMe, registerPersonal, registerCorporate } from '../controllers/auth.js';
import { authMiddleware } from '../middleware/auth.js';

const router = Router();

router.post('/login', login);
router.post('/register/personal', registerPersonal);
router.post('/register/corporate', registerCorporate);
router.get('/me', authMiddleware, getMe);

export default router;
