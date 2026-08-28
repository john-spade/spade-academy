import { Router } from 'express';
import { getMyCertificates, verifyCertificate, getAllCertificates } from '../controllers/certificate.js';
import { authMiddleware, requirePasswordSet } from '../middleware/auth.js';

const router = Router();

// Public: reached from the QR code printed on every certificate.
router.get('/verify/:code', verifyCertificate);

router.get('/my', authMiddleware, requirePasswordSet, getMyCertificates);
router.get('/all', authMiddleware, requirePasswordSet, getAllCertificates);

export default router;
