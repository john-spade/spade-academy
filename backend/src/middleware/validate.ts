import type { Response, NextFunction } from 'express';
import type { ZodTypeAny } from 'zod';
import type { AuthRequest } from './auth.js';

type Source = 'body' | 'query' | 'params';

/**
 * Parses and replaces the named request section with the schema's output, so
 * handlers receive typed, trimmed, defaulted values instead of raw input.
 */
export const validate = (schema: ZodTypeAny, source: Source = 'body') => {
    return (req: AuthRequest, res: Response, next: NextFunction) => {
        const result = schema.safeParse(req[source]);
        if (!result.success) {
            const issues = result.error.issues.map((issue) => ({
                field: issue.path.join('.') || '(root)',
                message: issue.message,
            }));
            return res.status(400).json({ message: 'Check the highlighted fields.', issues });
        }
        if (source === 'body') req.body = result.data;
        else Object.assign(req[source] as object, result.data);
        next();
    };
};
