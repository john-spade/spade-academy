import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    BookOpen,
    CheckCircle,
    Clock,
    AlertTriangle,
    LogOut,
    Spade,
    TrendingUp,
    Award
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import '../styles/guardDashboard.css';

export const GuardDashboardPage = () => {
    const [dashboardData, setDashboardData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [guardScore, setGuardScore] = useState(0); // Security Score State
    const { user, logout } = useAuth();
    const navigate = useNavigate();

    // Get watched lessons from localStorage (per-user) - Key must match LessonPlayerPage!
    const storageKey = `progress_${user?.$id || 'guest'}`;
    const [watchedLessons, setWatchedLessons] = useState(() => {
        const saved = localStorage.getItem(storageKey);
        return saved ? JSON.parse(saved) : [];
    });

    // Refresh watched lessons when user changes
    useEffect(() => {
        const saved = localStorage.getItem(storageKey);
        setWatchedLessons(saved ? JSON.parse(saved) : []);
    }, [storageKey]);

    useEffect(() => {
        if (!user) {
            // Wait for auth
        } else if (user.$id) {
            fetchDashboard();
        }
    }, [user, navigate]);

    const fetchDashboard = async () => {
        if (!user?.$id) return;

        try {
            // Fetch Dashboard and Score in parallel
            const [dashboardRes, scoreRes] = await Promise.all([
                api.getGuardDashboard(user.$id),
                api.getGuardScore(user.$id)
            ]);

            setGuardScore(scoreRes);
            const response = dashboardRes;

            if (response) {
                // Enhance trainings with localStorage progress
                const trainings = response.trainings || [];
                const enhancedTrainings = trainings.map((training) => {
                    const localProgress = calculateLocalProgress(training);
                    return {
                        ...training,
                        progress_percent: localProgress.progress,
                        status: localProgress.status,
                        completed_lessons: localProgress.watchedCount || 0,
                        total_lessons: localProgress.totalLessons || training.total_lessons
                    };
                });

                // Calculate overall stats
                const completed = enhancedTrainings.filter(t => t.status === 'completed').length;
                const inProgress = enhancedTrainings.filter(t => t.status === 'in_progress').length;
                const notStarted = enhancedTrainings.filter(t => t.status === 'not_started').length;

                const totalProgress = enhancedTrainings.length > 0
                    ? Math.round(enhancedTrainings.reduce((sum, t) => sum + t.progress_percent, 0) / enhancedTrainings.length)
                    : 0;

                setDashboardData({
                    ...response,
                    trainings: enhancedTrainings,
                    stats: {
                        ...response.stats,
                        completed,
                        in_progress: inProgress,
                        not_started: notStarted,
                        overall_progress: totalProgress
                    }
                });
            }
        } catch (err) {
            console.error("Dashboard error:", err);
            setError(err.message || 'Failed to load dashboard');
        } finally {
            setLoading(false);
        }
    };

    // Calculate progress from localStorage
    const calculateLocalProgress = (courseOrModule) => {
        let allLessons = [];

        // Handle if it's a Course (has modules)
        if (courseOrModule.modules) {
            courseOrModule.modules.forEach(m => {
                if (m.lessons) allLessons = [...allLessons, ...m.lessons];
            });
        }
        // Handle if it's a Module (has lessons directly)
        else if (courseOrModule.lessons) {
            allLessons = courseOrModule.lessons;
        }

        const totalLessons = allLessons.length;
        if (totalLessons === 0) return { progress: 0, status: 'not_started', watchedCount: 0, totalLessons: 0 };

        let watchedCount = 0;
        allLessons.forEach(lesson => {
            if (watchedLessons.includes(String(lesson.id)) || watchedLessons.includes(String(lesson.$id))) {
                watchedCount++;
            }
        });

        const progress = Math.round((watchedCount / totalLessons) * 100);
        let status = 'not_started';
        if (progress >= 100) status = 'completed';
        else if (progress > 0) status = 'in_progress';

        return { progress, status, watchedCount, totalLessons };
    };

    const handleLogout = () => {
        logout();
        navigate('/login');
    };

    const generateSlug = (title) => {
        return title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '');
    };

    const handleStartTraining = async (trainingModule) => {
        try {
            let courseSlug = '';
            if (trainingModule.courseId) {
                const course = await api.getCourseByModule(trainingModule.$id);
                courseSlug = course.slug || generateSlug(course.title);
            } else {
                const course = await api.getCourseByModule(trainingModule.$id || trainingModule.id);
                courseSlug = course.slug || generateSlug(course.title);
            }

            if (courseSlug) {
                navigate(`/guard/course/${courseSlug}`);
            } else {
                throw new Error("Could not determine course");
            }
        } catch (err) {
            console.error("Failed to redirect to course:", err);
            if (trainingModule.lessons && trainingModule.lessons.length > 0) {
                const firstLesson = trainingModule.lessons[0];
                const lSlug = firstLesson.slug || generateSlug(firstLesson.title);
                navigate(`/guard/dashboard/${lSlug}`);
            }
        }
    };

    const getStatusIcon = (status) => {
        switch (status) {
            case 'completed': return <CheckCircle className="status-icon completed" />;
            case 'in_progress': return <Clock className="status-icon in-progress" />;
            default: return <AlertTriangle className="status-icon not-started" />;
        }
    };

    const getStatusLabel = (status) => {
        switch (status) {
            case 'completed': return 'Completed';
            case 'in_progress': return 'In Progress';
            default: return 'Not Started';
        }
    };

    const getButtonLabel = (status) => {
        switch (status) {
            case 'completed': return 'Review';
            case 'in_progress': return 'Continue';
            default: return 'Start Training';
        }
    };

    if (loading) {
        return (
            <div className="guard-loading">
                <div className="loading-container">
                    <div className="loading-spinner-large"></div>
                    <img src="/SPADE Academy Logo.jpeg" alt="Spade" className="loading-logo" />
                </div>
                <p>Loading your dashboard...</p>
            </div>
        );
    }

    if (error) {
        return (
            <div className="guard-error">
                <AlertTriangle size={48} />
                <h2>Something went wrong</h2>
                <p>{error}</p>
                <button onClick={fetchDashboard}>Try Again</button>
            </div>
        );
    }

    const { stats, trainings } = dashboardData || {};

    return (
        <div className="guard-dashboard">
            {/* Header */}
            <header className="guard-header">
                <div className="dashboard-container header-content">
                    <div className="header-brand">
                        <img
                            src="/SPADE Academy Logo.jpeg"
                            alt="Spade Academy"
                            style={{ height: '40px', borderRadius: '8px' }}
                        />
                        <span>Spade Academy</span>
                    </div>
                    <div className="header-user">
                        {/* Security Score Pill */}
                        <div className="guard-score-pill" style={{
                            padding: '0.4rem 1rem',
                            background: '#f1f5f9',
                            borderRadius: '20px',
                            fontSize: '0.85rem',
                            fontWeight: '600',
                            color: '#0f172a',
                            border: '1px solid #e2e8f0',
                            marginRight: '1rem',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.5rem'
                        }}>
                            <Award size={16} color="#d0a868" />
                            Security Score: {guardScore}%
                        </div>

                        <span className="user-name">{user?.name}</span>
                        <button className="logout-btn" onClick={handleLogout}>
                            <LogOut size={18} />
                            Logout
                        </button>
                    </div>
                </div>
            </header>

            {/* Hero Section */}
            <section className="guard-hero">
                <div className="dashboard-container hero-inner">
                    <div className="hero-content">
                        <h1>Welcome back, <span style={{ textTransform: 'capitalize' }}>{user?.name?.split(' ')[0]}</span>!</h1>
                        <p>Complete your mandatory trainings to stay compliant</p>
                    </div>
                    <div className="hero-progress">
                        <div className="progress-circle">
                            <svg viewBox="0 0 100 100">
                                <circle className="progress-bg" cx="50" cy="50" r="45" />
                                <circle
                                    className="progress-bar"
                                    cx="50" cy="50" r="45"
                                    style={{
                                        strokeDasharray: `${(stats?.overall_progress || 0) * 2.83} 283`
                                    }}
                                />
                            </svg>
                            <div className="progress-text">
                                <span className="progress-value">{stats?.overall_progress || 0}%</span>
                                <span className="progress-label">Complete</span>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* Stats Cards */}
            <section className="guard-stats">
                <div className="stat-card total">
                    <div className="stat-icon">
                        <BookOpen size={24} />
                    </div>
                    <div className="stat-info">
                        <span className="stat-value">{stats?.total_trainings || 0}</span>
                        <span className="stat-label">Total Trainings</span>
                    </div>
                </div>
                <div className="stat-card completed">
                    <div className="stat-icon">
                        <CheckCircle size={24} />
                    </div>
                    <div className="stat-info">
                        <span className="stat-value">{stats?.completed || 0}</span>
                        <span className="stat-label">Completed</span>
                    </div>
                </div>
                <div className="stat-card in-progress">
                    <div className="stat-icon">
                        <TrendingUp size={24} />
                    </div>
                    <div className="stat-info">
                        <span className="stat-value">{stats?.in_progress || 0}</span>
                        <span className="stat-label">In Progress</span>
                    </div>
                </div>
                <div className="stat-card pending">
                    <div className="stat-icon">
                        <AlertTriangle size={24} />
                    </div>
                    <div className="stat-info">
                        <span className="stat-value">{stats?.not_started || 0}</span>
                        <span className="stat-label">Pending</span>
                    </div>
                </div>
            </section>

            {/* Trainings Section */}
            <div className="dashboard-container">
                <section className="guard-trainings">
                    <div className="section-header">
                        <h2>
                            <Award size={24} />
                            Mandatory Trainings
                        </h2>
                        <p>All trainings below are compulsory and must be completed</p>
                    </div>

                    {trainings?.length === 0 ? (
                        <div className="no-trainings">
                            <BookOpen size={48} />
                            <h3>No trainings available</h3>
                            <p>Check back later for new training modules</p>
                        </div>
                    ) : (
                        <div className="trainings-grid">
                            {trainings?.map((training) => (
                                <div
                                    key={training.id}
                                    className={`training-card ${training.status}`}
                                >


                                    <div className="training-thumbnail">
                                        {training.thumbnail ? (
                                            <img src={training.thumbnail} alt={training.title} />
                                        ) : (
                                            <div className="thumbnail-placeholder">
                                                <BookOpen size={32} />
                                            </div>
                                        )}
                                    </div>

                                    <div className="training-content">
                                        <h3>{training.title}</h3>
                                        <p>{training.description || 'Complete this training to stay compliant'}</p>

                                        <div className="training-meta">
                                            <span className="lessons-count">
                                                <BookOpen size={14} />
                                                {training.total_lessons} lessons
                                            </span>
                                            <span className={`status-badge ${training.status}`}>
                                                {getStatusIcon(training.status)}
                                                {getStatusLabel(training.status)}
                                            </span>
                                        </div>

                                        <div className="training-progress">
                                            <div className="progress-info">
                                                <span>Progress</span>
                                                <span>{training.progress_percent}%</span>
                                            </div>
                                            <div className="progress-track">
                                                <div
                                                    className="progress-fill"
                                                    style={{ width: `${training.progress_percent}%` }}
                                                ></div>
                                            </div>
                                        </div>

                                        <button
                                            className={`training-btn ${training.status}`}
                                            onClick={() => handleStartTraining(training)}
                                        >
                                            {getButtonLabel(training.status)}
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </section>
            </div>

            {/* Footer */}
            <footer className="guard-footer">
                <p>© 2024 Spade Security Services. All trainings are mandatory.</p>
            </footer>
        </div>
    );
};
