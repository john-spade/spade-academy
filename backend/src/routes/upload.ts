import { Router } from 'express';
import multer from 'multer';
import { authMiddleware } from '../middleware/auth.js';
import path from 'path';
import { STORAGE_ENDPOINT, STORAGE_BUCKET, STORAGE_PUBLIC_URL } from '../config.js';
import { uploadObject } from '../services/storage.js';

const router = Router();

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 1024 * 1024 * 1024 // 1GB limit for videos
    }
});

router.post('/', authMiddleware, (req, res) => {
    upload.single('file')(req, res, async (err) => {
        if (err instanceof multer.MulterError) {
            console.error('Multer error:', err);
            return res.status(400).json({ message: `Upload error: ${err.message}` });
        } else if (err) {
            console.error('Unknown upload error:', err);
            return res.status(500).json({ message: 'Upload failed' });
        }

        if (!req.file) {
            return res.status(400).json({ message: 'No file uploaded' });
        }

        const extension = path.extname(req.file.originalname);
        const key = `uploads/${Date.now()}-${Math.round(Math.random() * 1e9)}${extension}`;

        try {
            await uploadObject(key, req.file.buffer, req.file.mimetype);
        } catch (uploadError) {
            console.error('Object storage upload error:', uploadError);
            return res.status(502).json({ message: 'File upload failed' });
        }

        const baseUrl = STORAGE_PUBLIC_URL || `${STORAGE_ENDPOINT}/${STORAGE_BUCKET}`;
        const fileUrl = `${baseUrl}/${key}`;
        console.log('File uploaded successfully:', fileUrl);
        res.json({ url: fileUrl });
    });
});

export default router;
