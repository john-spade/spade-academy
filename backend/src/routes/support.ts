import { Router } from 'express';
import { authMiddleware, requirePasswordSet, platformAdminOnly } from '../middleware/auth.js';
import {
    myThreads, createThread, threadMessages, postMessage, inbox, updateThread,
} from '../controllers/support.js';

const router = Router();

// Everything here needs a real, established account.
router.use(authMiddleware, requirePasswordSet);

// Verge staff. Declared before "/threads/:id" so "inbox" is not read as an id.
router.get('/inbox', platformAdminOnly, inbox);
router.patch('/threads/:id', platformAdminOnly, updateThread);

// Either side of a conversation.
router.get('/threads', myThreads);
router.post('/threads', createThread);
router.get('/threads/:id', threadMessages);
router.post('/threads/:id/messages', postMessage);

export default router;
