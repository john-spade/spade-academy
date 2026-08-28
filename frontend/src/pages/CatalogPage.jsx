import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, RefreshCw, AlertTriangle } from 'lucide-react';
import api from '../services/api';
import { errorMessage } from '../lib/api-client';
import { useNotification } from '../context/NotificationContext';
import { LoadingScreen } from '../components/Common/LoadingScreen';
import '../styles/dashboard.css';

/** Self-service enrollment for anyone whose employer has not assigned a course. */
export function CatalogPage() {
    const navigate = useNavigate();
    const { notify } = useNotification();
    const [courses, setCourses] = useState(null);
    const [enrolledIds, setEnrolledIds] = useState(new Set());
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(null);

    useEffect(() => {
        let cancelled = false;
        Promise.all([api.publishedCourses(), api.myEnrollments().catch(() => [])])
            .then(([catalog, mine]) => {
                if (cancelled) return;
                setCourses(catalog);
                setEnrolledIds(new Set(mine.map((row) => row.courseId)));
            })
            .catch((err) => { if (!cancelled) setError(errorMessage(err, 'We could not load the catalog.')); });
        return () => { cancelled = true; };
    }, []);

    const handleEnroll = async (course) => {
        setBusy(course.id);
        try {
            const result = await api.enroll(course.id);
            notify({ type: 'success', message: result.message });
            navigate(`/training/${course.id}`);
        } catch (err) {
            notify({ type: 'error', message: errorMessage(err, 'We could not enroll you.') });
        } finally {
            setBusy(null);
        }
    };

    if (error) {
        return <div className="page-state error"><AlertTriangle size={24} aria-hidden="true" /><p>{error}</p></div>;
    }
    if (!courses) return <LoadingScreen message="Loading the catalog…" />;

    return (
        <div className="dashboard">
            <header className="dashboard-head">
                <div>
                    <p className="eyebrow">Course catalog</p>
                    <h1>Training you can take</h1>
                    <p className="sub">California compliance training for every employee.</p>
                </div>
            </header>

            {courses.length === 0 ? (
                <div className="empty-state">
                    <BookOpen size={28} aria-hidden="true" />
                    <p>No courses are published yet.</p>
                </div>
            ) : (
                <div className="course-grid">
                    {courses.map((course) => {
                        const enrolled = enrolledIds.has(course.id);
                        return (
                            <article key={course.id} className="course-card">
                                <h2>{course.title}</h2>
                                <p>{course.description}</p>
                                <p className="course-meta">
                                    {course.requiresAnnualRetraining
                                        ? <><RefreshCw size={14} aria-hidden="true" /> Renews every {course.renewalMonths} months</>
                                        : 'One-time completion'}
                                </p>
                                {enrolled ? (
                                    <button type="button" className="button ghost"
                                        onClick={() => navigate(`/training/${course.id}`)}>
                                        Continue
                                    </button>
                                ) : (
                                    <button type="button" className="button"
                                        onClick={() => handleEnroll(course)} disabled={busy === course.id}>
                                        {busy === course.id ? 'Enrolling…' : 'Enroll'}
                                    </button>
                                )}
                            </article>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

export default CatalogPage;
