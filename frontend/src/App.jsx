import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';
import { MainLayout } from './components/Layout/MainLayout';
import { LoadingScreen } from './components/Common/LoadingScreen';
import { isStaffHost } from './lib/host';
import './styles/global.css';
import './styles/components.css';

// Code splitting: the bundle was a single 737 kB chunk, which is a poor deal
// for the deskless employees this product is aimed at.
const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const AcceptInvitePage = lazy(() => import('./pages/AcceptInvitePage'));
const SignupPage = lazy(() => import('./pages/SignupPage'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'));
const VerifyCertificatePage = lazy(() => import('./pages/VerifyCertificatePage'));
const VerifyCertificateEntry = lazy(() => import('./pages/VerifyCertificateEntry'));
const VerifyEmailPage = lazy(() => import('./pages/VerifyEmailPage'));
const SetPasswordPage = lazy(() => import('./pages/SetPasswordPage'));
const WrongSurfacePage = lazy(() => import('./pages/WrongSurfacePage'));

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
const PlatformCourseModulesPage = lazy(() => import('./pages/PlatformCourseModulesPage'));
const PlatformModuleLessonsPage = lazy(() => import('./pages/PlatformModuleLessonsPage'));
const PlatformStatsPage = lazy(() => import('./pages/PlatformStatsPage'));
const SupportInboxPage = lazy(() => import('./pages/SupportInboxPage'));
const OwnerReviewPage = lazy(() => import('./pages/OwnerReviewPage'));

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

/**
 * Learner-facing routes.
 *
 * Verge staff have no training of their own to take. On the customer surface
 * they are told where their own console is rather than redirected in a circle.
 */
const RequireLearner = ({ children }) => {
    const { loading, isPlatformAdmin } = useAuth();
    if (loading) return <LoadingScreen message="Checking your session…" />;
    return isPlatformAdmin ? <WrongSurfacePage surface="customer" /> : children;
};

/**
 * The staff console's gate.
 *
 * A customer account that reaches this origin is shown the door rather than
 * bounced to "/", which on this host is the console itself and would loop.
 */
const RequireStaff = ({ children }) => {
    const { loading, isPlatformAdmin } = useAuth();
    if (loading) return <LoadingScreen message="Checking your session…" />;
    return isPlatformAdmin ? children : <WrongSurfacePage surface="staff" />;
};

/**
 * admin.<host> — the Verge operator console.
 *
 * Only staff screens are mounted here, and they sit at the root of this
 * origin: it is its own site, not a section of the customer app. Nothing
 * learner-facing exists on this hostname at all.
 */
function StaffRoutes() {
    const { user, loading } = useAuth();

    return (
        <Routes>
            <Route
                path="/login"
                element={loading ? <LoadingScreen /> : user ? <Navigate to="/" replace /> : <LoginPage />}
            />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/accept-invite" element={<AcceptInvitePage />} />
            <Route
                path="/set-password"
                element={loading ? <LoadingScreen /> : user ? <SetPasswordPage /> : <Navigate to="/login" replace />}
            />

            <Route path="/" element={<RequireAuth><MainLayout /></RequireAuth>}>
                <Route index element={<RequireStaff><PlatformStatsPage /></RequireStaff>} />
                <Route path="courses" element={<RequireStaff><PlatformCoursesPage /></RequireStaff>} />
                <Route path="courses/:courseId" element={<RequireStaff><PlatformCourseModulesPage /></RequireStaff>} />
                <Route path="courses/:courseId/modules/:moduleId" element={<RequireStaff><PlatformModuleLessonsPage /></RequireStaff>} />
                <Route path="inbox" element={<RequireStaff><SupportInboxPage /></RequireStaff>} />
                <Route path="users" element={<RequireStaff><PlatformUsersPage /></RequireStaff>} />
                <Route path="review" element={<RequireStaff><OwnerReviewPage /></RequireStaff>} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
    );
}

/** The customer app: personal learners and the employers who assign to them. */
function CustomerRoutes() {
    const { user, loading } = useAuth();

    return (
        <Routes>
            {/* Public */}
            <Route
                path="/login"
                element={loading ? <LoadingScreen /> : user ? <Navigate to="/" replace /> : <LoginPage />}
            />
            <Route
                path="/signup"
                element={loading ? <LoadingScreen /> : user ? <Navigate to="/" replace /> : <SignupPage />}
            />
            <Route path="/accept-invite" element={<AcceptInvitePage />} />
            {/* Public: opened from the confirmation email, possibly on a
                device that is not signed in. */}
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            {/* Reached from the QR code printed on every certificate. */}
            <Route path="/verify-certificate/:code" element={<VerifyCertificatePage />} />
            {/* The marketing site's lookup form is a GET form, so it can only
                send ?code=… — without this it fell through to the catch-all. */}
            <Route path="/verify-certificate" element={<VerifyCertificateEntry />} />

            {/* Signed in, but still holding a placeholder credential. */}
            <Route
                path="/set-password"
                element={loading ? <LoadingScreen /> : user ? <SetPasswordPage /> : <Navigate to="/login" replace />}
            />

            {/* Signed in */}
            <Route path="/" element={<RequireAuth><MainLayout /></RequireAuth>}>
                {/* Personal: the signed-in person's own training. */}
                <Route index element={<RequireLearner><PersonalDashboardPage /></RequireLearner>} />
                <Route path="plan" element={<RequireLearner><PlanReviewPage /></RequireLearner>} />
                <Route path="catalog" element={<RequireLearner><CatalogPage /></RequireLearner>} />
                <Route path="training/:courseId" element={<RequireLearner><CourseDetailPage /></RequireLearner>} />
                <Route path="training/:courseId/:lessonSlug" element={<RequireLearner><LessonPlayerPage /></RequireLearner>} />
                <Route path="certificates/:certCode" element={<RequireLearner><CertificatePage /></RequireLearner>} />

                {/* Corporate: the employer's workforce. */}
                <Route path="employer" element={<RequireEmployer><CorporateDashboardPage /></RequireEmployer>} />
                <Route path="employer/roster" element={<RequireEmployer managerOnly><EmployerRosterPage /></RequireEmployer>} />
                <Route path="employer/plan" element={<RequireEmployer><EmployerPlanPage /></RequireEmployer>} />
                <Route path="employer/questions" element={<RequireEmployer><EmployerQuestionsPage /></RequireEmployer>} />
                <Route path="employer/records" element={<RequireEmployer managerOnly><EmployerRecordsPage /></RequireEmployer>} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
    );
}

function AppRoutes() {
    // Read once per load: the hostname cannot change without a navigation,
    // and re-reading it per render would only invite the two route tables to
    // swap under a mounted component.
    const [staff] = React.useState(isStaffHost);

    return (
        <Suspense fallback={<LoadingScreen message="Loading…" />}>
            {staff ? <StaffRoutes /> : <CustomerRoutes />}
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
