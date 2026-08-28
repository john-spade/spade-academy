import { Router } from 'express';
import { getUsers, createUser, updateUser, deleteUser } from '../controllers/user.js';
import { authMiddleware, requirePasswordSet, platformAdminOnly } from '../middleware/auth.js';

const router = Router();
router.use(authMiddleware, requirePasswordSet, platformAdminOnly);

router.get('/', getUsers);
router.post('/', createUser);
router.patch('/:id', updateUser);
router.delete('/:id', deleteUser);

export default router;
