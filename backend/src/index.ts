import './config.js';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'path';
import { fileURLToPath } from 'url';

// Routes
import authRoutes from './routes/auth.js';
import dashboardRoutes from './routes/dashboard.js';
import courseRoutes from './routes/course.js';
import moduleRoutes from './routes/module.js';
import userRoutes from './routes/user.js';
import uploadRoutes from './routes/upload.js';
import notificationRoutes from './routes/notification.js';
import quizRoutes from './routes/quiz.js';
import progressRoutes from './routes/progress.js';
import certificateRoutes from './routes/certificate.js';
import complianceRoutes from './routes/compliance.js';
import siteRoutes from './routes/site.js';
import qaContactRoutes from './routes/qaContact.js';
import supportRoutes from './routes/support.js';
import entitlementRoutes from './routes/entitlement.js';
import enrollmentRoutes from './routes/enrollment.js';
import organizationRoutes from './routes/organization.js';
import planRoutes from './routes/plan.js';

import { PORT, NODE_ENV } from './config.js';
import { connectRedis } from './services/redis.js';
import { apiLimiter } from './middleware/rateLimit.js';

const app = express();
const port: number = Number(PORT) || 5000;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.set('trust proxy', 1);

// The staff console runs on its own hostname (admin.*), which makes it a
// separate origin from the customer app even though one build serves both.
// Both have to be listed or the console's very first API call is blocked.
const allowedOrigins = [
  'https://academy.spadesecurityservices.com',
  'https://admin.academy.spadesecurityservices.com',
  'https://spade-academy-frontend-production.up.railway.app',
  'https://spade-academy-backend-production.up.railway.app',
  'https://vergeacademy.com',
  'https://www.vergeacademy.com',
  'https://admin.vergeacademy.com',
  'http://localhost:5173',
  'http://admin.localhost:5173',
  'http://localhost:8080',
  'http://localhost:8084',
  'http://127.0.0.1:8080',
  'http://127.0.0.1:8084',
  'http://localhost:5000',
];

const corsOptions: cors.CorsOptions = {
  origin(origin, callback) {
    // Server-to-server calls and same-origin navigations send no Origin header.
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    callback(new Error(`Origin ${origin} is not allowed`));
  },
  credentials: true,
};

app.use(helmet({
  // Certificate images are served from this origin and embedded by the SPA.
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: false,
}));
app.use(cors(corsOptions));
app.options('/{*path}', cors(corsOptions));

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use('/api', apiLimiter);

app.use(express.static(path.join(__dirname, '../public'), {
  setHeaders: (res) => res.setHeader('Cache-Control', 'public, max-age=300'),
}));

app.get('/health', (_req, res) => res.json({ status: 'ok', env: NODE_ENV }));

app.use('/api/auth', authRoutes);
app.use('/api/admin/dashboard', dashboardRoutes);
app.use('/api/admin/courses', courseRoutes);
app.use('/api/admin/courses/:courseId/modules', moduleRoutes);
app.use('/api/admin/modules', moduleRoutes);
app.use('/api/admin/users', userRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/quizzes', quizRoutes);
app.use('/api/progress', progressRoutes);
app.use('/api/certificates', certificateRoutes);
app.use('/api/compliance', complianceRoutes);
app.use('/api/enrollments', enrollmentRoutes);
app.use('/api/entitlements', entitlementRoutes);
app.use('/api/sites', siteRoutes);
app.use('/api/qa-contacts', qaContactRoutes);
app.use('/api/support', supportRoutes);
app.use('/api/orgs', organizationRoutes);
app.use('/api/plans', planRoutes);

app.get('/', (_req, res) => {
  res.send('Verge Academy API');
});

app.use((req, res) => {
  res.status(404).json({ message: `No route for ${req.method} ${req.path}` });
});

// Central error handler. Never leak a stack trace or driver message to a client.
app.use((error: Error & { status?: number; statusCode?: number }, _req: Request, res: Response, _next: NextFunction) => {
  if (error?.message?.startsWith('Origin ')) {
    return res.status(403).json({ message: 'This origin is not allowed to call the API.' });
  }

  // A malformed JSON body is the caller's mistake, not ours. body-parser marks
  // these with a 4xx status, which was previously flattened to a 500.
  const status = error?.status ?? error?.statusCode;
  if (error instanceof SyntaxError && status === 400) {
    return res.status(400).json({ message: 'That request body is not valid JSON.' });
  }
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return res.status(status).json({ message: 'That request could not be processed.' });
  }

  console.error('[unhandled]', error);
  res.status(500).json({ message: 'Internal server error' });
});

app.listen(port, '0.0.0.0', () => {
  console.log(`Verge API listening on ${port} (${NODE_ENV})`);
  void connectRedis()
    .then(() => console.log('Redis connected'))
    .catch((error: Error) => console.error('Redis unavailable:', error.message));
});
