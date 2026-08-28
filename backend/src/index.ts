import './config.js';
import express from 'express';
import cors from 'cors';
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
import enrollmentRoutes from './routes/enrollment.js';
import organizationRoutes from './routes/organization.js';

import { PORT } from './config.js';
import { connectRedis } from './services/redis.js';

const app = express();
const port: number = Number(PORT) || 5000;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const allowedOrigins = [
  'https://academy.spadesecurityservices.com',
  'https://spade-academy-frontend-production.up.railway.app',
  'https://spade-academy-backend-production.up.railway.app',
  'https://vergeacademy.com',
  'http://localhost:5173',
  'http://localhost:8080',
  'http://localhost:8084',
  'http://127.0.0.1:8080',
  'http://127.0.0.1:8084',
  'http://localhost:5000'
];

const corsOptions = {
  origin: allowedOrigins,
  credentials: true
};

app.use(cors(corsOptions));

// ✅ Fixed: use '/{*path}' instead of '*'
app.options('/{*path}', cors(corsOptions));

app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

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
app.use('/api/orgs', organizationRoutes);

app.get('/', (req, res) => {
  res.send('Spade Academy LMS API');
});

app.listen(port, '0.0.0.0', () => {
  console.log(`Server is running on port ${port}`);
  void connectRedis().then(() => {
    console.log('Redis connected');
  }).catch((error: Error) => {
    console.error('Redis unavailable:', error.message);
  });
});
