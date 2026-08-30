import { Router } from 'express';
import { z } from 'zod';
import {
    listQaContacts, createQaContact, updateQaContact, myQaContacts,
} from '../controllers/qaContact.js';
import { authMiddleware, requirePasswordSet, requireMemberRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();
router.use(authMiddleware, requirePasswordSet);

// What a learner is shown at the Q&A step. Before the parameterised routes so
// "mine" is never read as a contact id.
router.get('/mine', myQaContacts);

// Designating who answers is an administrative act, so it sits with the roles
// accountable for the plan rather than with the contact themselves.
const admins = requireMemberRole(['OWNER', 'ADMIN']);

const contactSchema = z.object({
    fullName: z.string().trim().min(2, 'Enter their full name').max(120),
    jobTitle: z.string().trim().min(2, 'Enter their job title').max(120),
    email: z.string().trim().email('Enter a valid email address'),
    phoneNumber: z.string().trim().max(40).optional(),
    department: z.string().trim().max(120).optional(),
    isPrimary: z.boolean().optional(),
});

router.get('/', admins, listQaContacts);
router.post('/', admins, validate(contactSchema), createQaContact);
router.patch('/:id', admins, validate(contactSchema.partial().extend({
    isActive: z.boolean().optional(),
})), updateQaContact);

export default router;
