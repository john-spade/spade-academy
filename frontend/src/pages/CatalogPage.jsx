import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, RefreshCw, AlertTriangle, Lock, Building2, CheckCircle2 } from 'lucide-react';
import api from '../services/api';
import { errorMessage } from '../lib/api-client';
import { useNotification } from '../context/NotificationContext';
import { useAuth } from '../context/AuthContext';
import { LoadingScreen } from '../components/Common/LoadingScreen';
import { MARKETING_CONTACT } from '../lib/marketing';
import '../styles/adminConsole.css';
import '../styles/dashboard.css';

const money = (cents) => `$${((cents ?? 0) / 100).toFixed(2)}`;

/** Self-service enrollment for anyone whose employer has not assigned a course. */
export function CatalogPage() {
    const navigate = useNavigate();
    const { notify } = useNotification();
    const { user } = useAuth();
    const [courses, setCourses] = useState(null);
    const [enrolledIds, setEnrolledIds] = useState(new Set());
    const [unlock, setUnlock] = useState(null);
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(null);

    const isCorporate = Boolean(user?.organizationId);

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

    const available = courses.length;
    const unlocked = courses.filter((c) => !c.locked || enrolledIds.has(c.id)).length;

    return (
        <div className="admin-console">
            <header className="console-head">
                <div>
                    <p className="eyebrow">Course catalog</p>
                    <h1>Training you can take</h1>
                </div>
            </header>

            <div className="metric-row">
                <article className="metric-card">
                    <header><h2>Available</h2><BookOpen size={17} aria-hidden="true" /></header>
                    <p className="metric-value">{available}</p>
                    <p className="metric-caption">Published in California</p>
                </article>
                <article className="metric-card">
                    <header><h2>Open to you</h2><CheckCircle2 size={17} aria-hidden="true" /></header>
                    <p className="metric-value">{unlocked}</p>
                    <p className="metric-caption">
                        {isCorporate ? 'Covered by your employer' : 'Unlocked on your account'}
                    </p>
                </article>
                <article className="metric-card">
                    <header><h2>Seat price</h2><Lock size={17} aria-hidden="true" /></header>
                    <p className="metric-value">{isCorporate ? '—' : '$9.99'}</p>
                    <p className="metric-caption">
                        {isCorporate ? 'Your employer holds the seat' : 'Per annual training cycle'}
                    </p>
                </article>
            </div>

            <section className="panel">
                <div className="panel-head">
                    <div>
                        <h2>California compliance training</h2>
                        <p className="panel-sub">
                            {isCorporate
                                ? 'Assigned and paid for by your employer.'
                                : 'Unlock a course once and it stays open for the rest of the training cycle.'}
                        </p>
                    </div>
                </div>

                {available === 0 ? (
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
                            return (
                                <article key={course.id} className={`course-card${locked ? ' is-locked' : ''}`}>
                                    <div className="course-card-tags">
                                        {enrolled && <span className="pill pill-good">Enrolled</span>}
                                        {locked && (
                                            <span className="pill pill-warn">
                                                <Lock size={12} aria-hidden="true" /> {money(course.priceUsdCents)}
                                            </span>
                                        )}
                                    </div>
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
                                            <Lock size={15} aria-hidden="true" /> Unlock for {money(course.priceUsdCents)}
                                        </button>
                                    ) : (
                                        <button type="button" className="button"
                                            onClick={() => handleEnroll(course)} disabled={busy === course.id}>
                                            {busy === course.id ? 'Enrolling…' : 'Start this course'}
                                        </button>
                                    )}
                                </article>
                            );
                        })}
                    </div>
                )}
            </section>

            {unlock && (
                <div className="modal-scrim" role="dialog" aria-modal="true" aria-label="Unlock course">
                    <div className="panel modal-panel">
                        <div className="panel-head">
                            <div>
                                <p className="eyebrow">Unlock course</p>
                                <h2>{unlock.title}</h2>
                            </div>
                            <span className="pill pill-warn">
                                <Lock size={12} aria-hidden="true" /> {money(unlock.priceUsdCents)}
                            </span>
                        </div>

                        <div className="stat-row">
                            <div className="stat-tile">
                                <span className="stat-label">Price</span>
                                <span className="stat-value">{money(unlock.priceUsdCents)}</span>
                                <span className="stat-label">Per annual training cycle</span>
                            </div>
                            <div className="stat-tile">
                                <span className="stat-label">Access</span>
                                <span className="stat-value">12 mo</span>
                                <span className="stat-label">Until the cycle renews</span>
                            </div>
                        </div>

                        <p className="page-sub">
                            Checkout is not open yet. Contact us and we will unlock this course on your
                            account; it then stays available for the rest of the cycle.
                        </p>

                        <div className="callout callout-action">
                            <Building2 size={17} aria-hidden="true" />
                            <p>
                                If your employer assigns this training, you do not pay for it.
                                Ask them to invite you instead.
                            </p>
                        </div>

                        <div className="head-actions modal-actions">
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
