import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, RefreshCw, AlertTriangle, Lock } from 'lucide-react';
import api from '../services/api';
import { errorMessage } from '../lib/api-client';
import { useNotification } from '../context/NotificationContext';
import { LoadingScreen } from '../components/Common/LoadingScreen';
import { MARKETING_CONTACT } from '../lib/marketing';
import '../styles/dashboard.css';

/** Self-service enrollment for anyone whose employer has not assigned a course. */
export function CatalogPage() {
    const navigate = useNavigate();
    const { notify } = useNotification();
    const [courses, setCourses] = useState(null);
    const [enrolledIds, setEnrolledIds] = useState(new Set());
    const [unlock, setUnlock] = useState(null);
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
                        // The server decides this for the current training cycle.
                        // Corporate learners are never locked: their access comes
                        // from the seat their employer bought.
                        const locked = course.locked && !enrolled;
                        const price = ((course.priceUsdCents ?? 0) / 100).toFixed(2);
                        return (
                            <article key={course.id} className={`course-card${locked ? ' is-locked' : ''}`}>
                                {locked && (
                                    <p className="course-lock">
                                        <Lock size={13} aria-hidden="true" /> ${price} to unlock
                                    </p>
                                )}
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
                                ) : locked ? (
                                    <button type="button" className="button" onClick={() => setUnlock(course)}>
                                        Unlock for ${price}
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

            {unlock && (
                <div className="unlock-overlay" role="dialog" aria-modal="true" aria-label="Unlock course">
                    <div className="unlock-panel">
                        <Lock size={26} aria-hidden="true" />
                        <h2>Unlock {unlock.title}</h2>
                        <p className="unlock-price">
                            ${((unlock.priceUsdCents ?? 0) / 100).toFixed(2)}
                            <span>per annual training cycle</span>
                        </p>
                        <p>
                            Checkout is not open yet. Contact us and we will unlock this course on
                            your account; it then stays available for the rest of the cycle.
                        </p>
                        <p className="unlock-note">
                            If your employer assigns this training, you do not pay for it. Ask them
                            to invite you instead.
                        </p>
                        <div className="unlock-actions">
                            <a className="button" href={MARKETING_CONTACT} target="_blank" rel="noreferrer">
                                Contact Verge
                            </a>
                            <button type="button" className="button ghost" onClick={() => setUnlock(null)}>
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

export default CatalogPage;
