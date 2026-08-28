import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';
import { MainLayout } from './components/Layout/MainLayout';
import { LoadingScreen } from './components/Common/LoadingScreen';
import './styles/global.css';

// Code splitting: the bundle was a single 737 kB chunk, which is a poor deal
// for the deskless employees this product is aimed at.
const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const AcceptInvitePage = lazy(() => import('./pages/AcceptInvitePage'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'));
const VerifyCertificatePage = lazy(() => import('./pages/VerifyCertificatePage'));
const SetPasswordPage = lazy(() => import('./pages/SetPasswordPage'));

const PersonalDashboardPage = lazy(() => import('./pages/PersonalDashboardPage'));
const CorporateDashboardPage = lazy(() => import('./pages/CorporateDashboardPage'));
const PlanReviewPage = lazy(() => import('./pages/PlanReviewPage'));
const CatalogPage = lazy(() => import('./pages/CatalogPage'));
const CourseDetailPage = lazy(() => import('./pages/CourseDetailPage').then((m) => ({ default: m.CourseDetailPage })));
const LessonPlayerPage = lazy(() => import('./pages/LessonPlayerPage'));
const CertificatePage = lazy(() => import('./pages/CertificatePage').then((m) => ({ default: m.CertificatePage })));

const EmployerRosterPage = lazy(() => import('./pages/EmployerRosterPage'));
const EmployerPlanPage = lazy(() => import('./pages/EmployerPlanPage'));
const EmployerQuestionsPage = lazy(() => import('./pages/EmployerQuestionsPage'));
const EmployerRecordsPage = lazy(() => import('./pages/EmployerRecordsPage'));

const PlatformUsersPage = lazy(() => import('./pages/UsersPage').then((m) => ({ default: m.UsersPage })));
const PlatformCoursesPage = lazy(() => import('./pages/CoursesPage').then((m) => ({ default: m.CoursesPage })));
const PlatformStatsPage = lazy(() => import('./pages/PlatformStatsPage'));

/** Any signed-in account. Invited accounts are pushed to password setup first. */
const RequireAuth = ({ children }) => {
    const { user, loading, needsPasswordSetup } = useAuth();
    const location = useLocation();

    if (loading) return <LoadingScreen message="Checking your session…" />;
    if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
    if (needsPasswordSetup && location.pathname !== '/set-password') {
        return <Navigate to="/set-password" replace />;
    }
    return children;
};

/** Employer-side routes: owners, admins, managers, knowledgeable contacts. */
const RequireEmployer = ({ children, managerOnly = false }) => {
    const { loading, isEmployer, canManageWorkforce } = useAuth();
    if (loading) return <LoadingScreen message="Checking your session…" />;
    const allowed = managerOnly ? canManageWorkforce : isEmployer;
    return allowed ? children : <Navigate to="/" replace />;
};

/** Verge staff only. */
const RequirePlatformAdmin = ({ children }) => {
    const { loading, isPlatformAdmin } = useAuth();
    if (loading) return <LoadingScreen message="Checking your session…" />;
    return isPlatformAdmin ? children : <Navigate to="/" replace />;
};

function AppRoutes() {
    const { user, loading } = useAuth();

    return (
        <Suspense fallback={<LoadingScreen message="Loading…" />}>
            <Routes>
                {/* Public */}
                <Route
                    path="/login"
                    element={loading ? <LoadingScreen /> : user ? <Navigate to="/" replace /> : <LoginPage />}
                />
                <Route path="/accept-invite" element={<AcceptInvitePage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                {/* Reached from the QR code printed on every certificate. */}
                <Route path="/verify-certificate/:code" element={<VerifyCertificatePage />} />

                {/* Signed in, but still holding a placeholder credential. */}
                <Route
                    path="/set-password"
                    element={loading ? <LoadingScreen /> : user ? <SetPasswordPage /> : <Navigate to="/login" replace />}
                />

                {/* Signed in */}
                <Route path="/" element={<RequireAuth><MainLayout /></RequireAuth>}>
                    {/* Personal: the signed-in person's own training. */}
                    <Route index element={<PersonalDashboardPage />} />
                    <Route path="plan" element={<PlanReviewPage />} />
                    <Route path="catalog" element={<CatalogPage />} />
                    <Route path="training/:courseId" element={<CourseDetailPage />} />
                    <Route path="training/:courseId/:lessonSlug" element={<LessonPlayerPage />} />
                    <Route path="certificates/:certCode" element={<CertificatePage />} />

                    {/* Corporate: the employer's workforce. */}
                    <Route path="employer" element={<RequireEmployer><CorporateDashboardPage /></RequireEmployer>} />
                    <Route path="employer/roster" element={<RequireEmployer managerOnly><EmployerRosterPage /></RequireEmployer>} />
                    <Route path="employer/plan" element={<RequireEmployer><EmployerPlanPage /></RequireEmployer>} />
                    <Route path="employer/questions" element={<RequireEmployer><EmployerQuestionsPage /></RequireEmployer>} />
                    <Route path="employer/records" element={<RequireEmployer managerOnly><EmployerRecordsPage /></RequireEmployer>} />

                    {/* Verge staff. */}
                    <Route path="platform" element={<RequirePlatformAdmin><PlatformStatsPage /></RequirePlatformAdmin>} />
                    <Route path="platform/courses" element={<RequirePlatformAdmin><PlatformCoursesPage /></RequirePlatformAdmin>} />
                    <Route path="platform/users" element={<RequirePlatformAdmin><PlatformUsersPage /></RequirePlatformAdmin>} />
                </Route>

                <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
        </Suspense>
    );
}

export default function App() {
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
