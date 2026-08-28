import { Router } from 'express';
import { z } from 'zod';
import {
    myOrganization, orgMembers, addKnowledgeableContact, inviteEmployee,
    updateOrganization, assignCourse, orgCompletions, uploadRoster,
    resendInvite, removeMember, sendReminders,
} from '../controllers/organization.js';
import { authMiddleware, requirePasswordSet, requireMemberRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { heavyLimiter } from '../middleware/rateLimit.js';

const router = Router();
router.use(authMiddleware, requirePasswordSet);

const memberRoleSchema = z.enum(['ADMIN', 'MANAGER', 'LEARNER', 'KNOWLEDGEABLE_CONTACT']);
const personSchema = z.object({
    fullName: z.string().trim().min(2, 'Enter their full name').max(120),
    email: z.string().trim().email('Enter a valid email address'),
    jobTitle: z.string().trim().max(120).optional(),
    role: memberRoleSchema.optional(),
});

router.get('/mine', myOrganization);
router.get('/mine/members', requireMemberRole(['OWNER', 'ADMIN', 'MANAGER']), orgMembers);
router.get('/mine/completions', requireMemberRole(['OWNER', 'ADMIN', 'MANAGER']), orgCompletions);

router.patch('/mine', requireMemberRole(['OWNER', 'ADMIN']), validate(z.object({
    planVersion: z.string().trim().max(80).optional(),
    renewalMonths: z.coerce.number().int().min(1).max(120).optional(),
    employeeCount: z.coerce.number().int().min(0).max(1_000_000).optional(),
    seatsPurchased: z.coerce.number().int().min(0).max(1_000_000).optional(),
    caLocations: z.array(z.string().trim().max(160)).max(200).optional(),
    trainingNeed: z.string().trim().max(2000).optional(),
    defaultLocale: z.enum(['en', 'es', 'zh', 'tl', 'vi', 'ko']).optional(),
    status: z.enum(['REQUESTED', 'ACTIVE', 'SUSPENDED']).optional(),
})), updateOrganization);

router.post('/mine/knowledgeable-contact', requireMemberRole(['OWNER', 'ADMIN']), validate(personSchema), addKnowledgeableContact);
router.post('/mine/invites', requireMemberRole(['OWNER', 'ADMIN']), validate(personSchema), inviteEmployee);
router.post('/mine/invites/:userId/resend', requireMemberRole(['OWNER', 'ADMIN']), resendInvite);
router.delete('/mine/members/:userId', requireMemberRole(['OWNER', 'ADMIN']), removeMember);

router.post('/mine/roster', heavyLimiter, requireMemberRole(['OWNER', 'ADMIN']), uploadRoster);
router.post('/mine/assignments', requireMemberRole(['OWNER', 'ADMIN']), validate(z.object({
    userId: z.string().uuid('Choose an employee'),
    courseId: z.string().uuid('Choose a course'),
    dueAt: z.coerce.date().optional(),
})), assignCourse);
router.post('/mine/reminders', heavyLimiter, requireMemberRole(['OWNER', 'ADMIN', 'MANAGER']), sendReminders);

export default router;
