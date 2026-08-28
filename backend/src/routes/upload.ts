import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import crypto from 'crypto';
import { authMiddleware, requirePasswordSet, type AuthRequest } from '../middleware/auth.js';
import { heavyLimiter } from '../middleware/rateLimit.js';
import { STORAGE_ENDPOINT, STORAGE_BUCKET, STORAGE_PUBLIC_URL, MAX_VIDEO_BYTES, MAX_DOCUMENT_BYTES, MAX_IMAGE_BYTES } from '../config.js';
import { uploadObject } from '../services/storage.js';

const router = Router();

/**
 * Upload kinds, each with its own audience and ceiling.
 *
 * The previous build let any signed-in learner push a 1 GB file of any type,
 * which made the bucket an open relay attached to the customer's bill.
 */
const KINDS = {
    // Course media. Verge staff only.
    video: {
        mimes: ['video/mp4', 'video/webm', 'video/quicktime'],
        maxBytes: MAX_VIDEO_BYTES,
        allow: (req: AuthRequest) => req.user?.role === 'ADMIN',
    },
    image: {
        mimes: ['image/png', 'image/jpeg', 'image/webp'],
        maxBytes: MAX_IMAGE_BYTES,
        allow: (req: AuthRequest) => req.user?.role === 'ADMIN',
    },
    // The employer's written plan. Their own owners and admins.
    plan: {
        mimes: ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
        maxBytes: MAX_DOCUMENT_BYTES,
        allow: (req: AuthRequest) => Boolean(req.user?.memberRole && ['OWNER', 'ADMIN'].includes(req.user.memberRole)),
    },
} as const;

type Kind = keyof typeof KINDS;

const EXTENSIONS: Record<string, string> = {
    'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov',
    'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp',
    'application/pdf': '.pdf', 'application/msword': '.doc',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
};

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_VIDEO_BYTES, files: 1 },
});

router.post('/', heavyLimiter, authMiddleware, requirePasswordSet, (req: AuthRequest, res) => {
    const kind = String(req.query.kind || 'image') as Kind;
    const spec = KINDS[kind];

    if (!spec) {
        return res.status(400).json({ message: `Unknown upload kind. Use one of: ${Object.keys(KINDS).join(', ')}.` });
    }
    if (!spec.allow(req)) {
        return res.status(403).json({ message: 'Your role does not allow uploading this kind of file.' });
    }

    upload.single('file')(req, res, async (err) => {
        if (err instanceof multer.MulterError) {
            return res.status(400).json({ message: `Upload error: ${err.message}` });
        }
        if (err) {
            console.error('Upload error:', err);
            return res.status(500).json({ message: 'Upload failed' });
        }
        if (!req.file) {
            return res.status(400).json({ message: 'Choose a file to upload.' });
        }

        const { mimetype, size, buffer, originalname } = req.file;

        if (!(spec.mimes as readonly string[]).includes(mimetype)) {
            return res.status(415).json({
                message: `That file type is not accepted here. Allowed: ${spec.mimes.join(', ')}.`,
            });
        }
        if (size > spec.maxBytes) {
            return res.status(413).json({
                message: `That file is ${(size / 1024 / 1024).toFixed(1)} MB. The limit for ${kind} uploads is ${(spec.maxBytes / 1024 / 1024).toFixed(0)} MB.`,
            });
        }

        // Never build a storage key from the client's filename.
        const extension = EXTENSIONS[mimetype] ?? path.extname(originalname).slice(0, 10).replace(/[^.a-z0-9]/gi, '');
        const key = `${kind}/${Date.now()}-${crypto.randomBytes(8).toString('hex')}${extension}`;

        try {
            await uploadObject(key, buffer, mimetype);
        } catch (uploadError) {
            console.error('Object storage upload error:', uploadError);
            return res.status(502).json({ message: 'File upload failed. Try again in a moment.' });
        }

        const baseUrl = STORAGE_PUBLIC_URL || `${STORAGE_ENDPOINT}/${STORAGE_BUCKET}`;
        res.json({ url: `${baseUrl}/${key}`, fileName: originalname, size, contentType: mimetype });
    });
});

export default router;
