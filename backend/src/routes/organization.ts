import { Router } from 'express';
import {
    myOrganization,
    orgMembers,
    addKnowledgeableContact,
    inviteEmployee,
    updateOrganization,
    assignCourse,
    orgCompletions,
    uploadRoster,
} from '../controllers/organization.js';
import { authMiddleware } from '../middleware/auth.js';

const router = Router();

router.use(authMiddleware);

router.get('/mine', myOrganization);
router.get('/mine/members', orgMembers);
router.get('/mine/completions', orgCompletions);
router.patch('/mine', updateOrganization);
router.post('/mine/knowledgeable-contact', addKnowledgeableContact);
router.post('/mine/invites', inviteEmployee);
router.post('/mine/roster', uploadRoster);
router.post('/mine/assignments', assignCourse);

export default router;
