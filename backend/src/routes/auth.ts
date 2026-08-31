import { Router } from 'express';
import { z } from 'zod';
import {
    login, getMe, registerPersonal, registerCorporate, refresh,
    inspectInvite, acceptInvite, requestPasswordReset, resetPassword, changePassword,
    verifyEmail, resendEmailVerification, firebaseMailSession, firebaseConfirmEmail,
} from '../controllers/auth.js';
import { authMiddleware } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { authLimiter } from '../middleware/rateLimit.js';

const router = Router();

const localeSchema = z.enum(['en', 'es', 'zh', 'tl', 'vi', 'ko']).optional();

const personalSchema = z.object({
    fullName: z.string().trim().min(2, 'Enter your full name').max(120),
    email: z.string().trim().email('Enter a valid email address'),
    password: z.string().min(10, 'Password must be at least 10 characters'),
    jobTitle: z.string().trim().max(120).optional(),
    locale: localeSchema,
});

const corporateSchema = z.object({
    organizationName: z.string().trim().min(2, 'Enter your company name').max(160),
    adminName: z.string().trim().min(2, 'Enter the administrator name').max(120),
    workEmail: z.string().trim().email('Enter a valid work email address'),
    password: z.string().min(10, 'Password must be at least 10 characters'),
    jobTitle: z.string().trim().max(120).optional(),
    contactPhone: z.string().trim().max(40).optional(),
    employeeCount: z.coerce.number().int().min(0).max(1_000_000).optional(),
    caLocations: z.array(z.string().trim().max(160)).max(200).optional(),
    trainingNeed: z.string().trim().max(2000).optional(),
    planVersion: z.string().trim().max(80).optional(),
    defaultLocale: localeSchema,
});

router.post('/login', authLimiter, login);
router.post('/register/personal', authLimiter, validate(personalSchema), registerPersonal);
router.post('/register/corporate', authLimiter, validate(corporateSchema), registerCorporate);
router.post('/refresh', refresh);

router.get('/invites/:token', inspectInvite);
router.post('/invites/accept', authLimiter, validate(z.object({
    token: z.string().min(10),
    password: z.string().min(10, 'Password must be at least 10 characters'),
})), acceptInvite);

router.post('/email/verify', authLimiter, validate(z.object({
    token: z.string().min(10),
})), verifyEmail);
router.post('/email/verify/resend', authMiddleware, authLimiter, resendEmailVerification);

// Trial email delivery through Firebase. Rate limited like the SMTP resend:
// each call sends a real message, so the limit is the point.
router.post('/firebase/session', authMiddleware, authLimiter, firebaseMailSession);
router.post('/firebase/confirm', authMiddleware, firebaseConfirmEmail);

router.post('/password/forgot', authLimiter, requestPasswordReset);
router.post('/password/reset', authLimiter, validate(z.object({
    token: z.string().min(10),
    password: z.string().min(10, 'Password must be at least 10 characters'),
})), resetPassword);
router.post('/password/change', authMiddleware, validate(z.object({
    currentPassword: z.string().optional(),
    newPassword: z.string().min(10, 'Password must be at least 10 characters'),
})), changePassword);

router.get('/me', authMiddleware, getMe);

export default router;
