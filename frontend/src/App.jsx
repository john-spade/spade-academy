import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';
import { MainLayout } from './components/Layout/MainLayout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { CoursesPage } from './pages/CoursesPage';
import { CourseDetailPage } from './pages/CourseDetailPage';
import LessonPlayerPage from './pages/LessonPlayerPage';
import { CertificatePage } from './pages/CertificatePage';
import { StudentsPage } from './pages/StudentsPage';
import { StudentProfilePage } from './pages/StudentProfilePage';
import { GuardDashboardPage } from './pages/GuardDashboardPage';
import { UsersPage } from './pages/UsersPage';
import { TrainingPage } from './pages/TrainingPage';
import { AdminCertificatesPage } from './pages/AdminCertificatesPage';
import { LoadingScreen } from './components/Common/LoadingScreen';
import './styles/global.css';

// Protected Route for Admin
const AdminRoute = ({ children }) => {
  const { user, loading } = useAuth();

  if (loading) return <LoadingScreen message="Verifying session..." />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'admin') return <Navigate to="/guard/dashboard" replace />;

  return children;
};

// Protected Route for Guards
const GuardRoute = ({ children }) => {
  const { user, loading } = useAuth();

  if (loading) return <LoadingScreen message="Loading detailed profile..." />;
  if (!user) return <Navigate to="/login" replace />;

  return children;
};

function AppRoutes() {
  const { user } = useAuth();

  return (
    <Routes>
      {/* Login Route */}
      <Route path="/login" element={
        user ? (
          user.role === 'admin' ? <Navigate to="/" replace /> : <Navigate to="/guard/dashboard" replace />
        ) : (
          <LoginPage />
        )
      } />

      {/* Guard Routes */}
      <Route path="/guard/dashboard" element={<GuardRoute><GuardDashboardPage /></GuardRoute>} />
      <Route path="/guard/course/:courseSlug" element={<GuardRoute><CourseDetailPage /></GuardRoute>} />
      <Route path="/guard/dashboard/:lessonSlug" element={<GuardRoute><LessonPlayerPage /></GuardRoute>} />
      <Route path="/guard/certificate/:courseSlug" element={<GuardRoute><CertificatePage /></GuardRoute>} />

      {/* Admin Routes */}
      <Route path="/" element={
        <AdminRoute>
          <MainLayout />
        </AdminRoute>
      }>
        <Route index element={<DashboardPage />} />
        <Route path="courses" element={<CoursesPage />} />
        <Route path="courses/:courseSlug" element={<CourseDetailPage />} />
        <Route path="courses/:courseSlug/:lessonSlug" element={<LessonPlayerPage />} />
        {/* Legacy route kept for safety, but primary navigation should use the one above */}
        <Route path="lessons/:lessonSlug" element={<LessonPlayerPage />} />
        <Route path="students" element={<StudentsPage />} />
        <Route path="students/:id" element={<StudentProfilePage />} />
        <Route path="users" element={<UsersPage />} />
        <Route path="certificates" element={<AdminCertificatesPage />} />
        <Route path="settings" element={<div>Settings Page</div>} />
      </Route>

      {/* Default - redirect to guard dashboard */}
      <Route path="*" element={<Navigate to="/guard/dashboard" replace />} />
    </Routes>
  );
}

function App() {
  return (
    <AuthProvider>
      <NotificationProvider>
        <Router>
          <AppRoutes />
        </Router>
      </NotificationProvider>
    </AuthProvider>
  );
}

export default App;
