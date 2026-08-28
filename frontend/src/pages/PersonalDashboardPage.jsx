import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
    BookOpen, Award, AlertTriangle, Clock, FileText, ArrowRight, CheckCircle2,
} from 'lucide-react';
import api from '../services/api';
import { errorMessage } from '../lib/api-client';
import { useAuth } from '../context/AuthContext';
import { LoadingScreen } from '../components/Common/LoadingScreen';
import '../styles/dashboard.css';

const formatDate = (value) =>
    value ? new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : null;

const StatTile = ({ icon: Icon, label, value, tone = 'neutral' }) => (
    <div className={`stat-tile tone-${tone}`}>
        <Icon size={18} aria-hidden="true" />
        <span className="stat-value">{value}</span>
        <span className="stat-label">{label}</span>
    </div>
);

/**
 * The personal dashboard: one employee's own training.
 *
 * Every account has this view, including employer administrators — managing a
 * workforce and completing your own assigned training are separate jobs.
 */
export function PersonalDashboardPage() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const [data, setData] = useState(null);
    const [error, setError] = useState(null);

    useEffect(() => {
        let cancelled = false;
        api.personalDashboard()
            .then((payload) => { if (!cancelled) setData(payload); })
            .catch((err) => { if (!cancelled) setError(errorMessage(err, 'We could not load your training.')); });
        return () => { cancelled = true; };
    }, []);

    if (error) {
        return (
            <div className="page-state error">
                <AlertTriangle size={24} aria-hidden="true" />
                <p>{error}</p>
            </div>
        );
    }

    if (!data) return <LoadingScreen message="Loading your training…" />;

    const { summary, assignments, planAcknowledgement } = data;
    const firstName = (user?.fullName ?? '').split(' ')[0] || 'there';

    return (
        <div className="dashboard personal-dashboard">
            <header className="dashboard-head">
                <div>
                    <p className="eyebrow">Your training</p>
                    <h1>Hello, {firstName}.</h1>
                    <p className="sub">
                        {summary.assigned === 0
                            ? 'Nothing is assigned to you right now.'
                            : summary.completed === summary.assigned
                                ? 'Everything assigned to you is complete.'
                                : `${summary.assigned - summary.completed} of ${summary.assigned} still to finish.`}
                    </p>
                </div>
            </header>

            {planAcknowledgement?.required && (
                <div className="callout callout-action">
                    <FileText size={20} aria-hidden="true" />
                    <div>
                        <strong>Review your workplace plan first</strong>
                        <p>
                            Your employer published a Workplace Violence Prevention Plan. California requires
                            you to review and sign off on it before your training unlocks.
                        </p>
                    </div>
                    <button type="button" className="button" onClick={() => navigate('/plan')}>
                        Review the plan
                    </button>
                </div>
            )}

            {summary.overdue > 0 && (
                <div className="callout callout-warn">
                    <AlertTriangle size={20} aria-hidden="true" />
                    <p>
                        <strong>{summary.overdue} assignment{summary.overdue === 1 ? ' is' : 's are'} past due.</strong>{' '}
                        Finish {summary.overdue === 1 ? 'it' : 'them'} as soon as you can.
                    </p>
                </div>
            )}

            <div className="stat-row">
                <StatTile icon={BookOpen} label="Assigned" value={summary.assigned} />
                <StatTile icon={CheckCircle2} label="Completed" value={summary.completed} tone="good" />
                <StatTile icon={Clock} label="In progress" value={summary.inProgress} />
                <StatTile icon={Award} label="Certificates" value={summary.certificates} tone="good" />
                {summary.overdue > 0 && <StatTile icon={AlertTriangle} label="Overdue" value={summary.overdue} tone="bad" />}
                {summary.expiringSoon > 0 && (
                    <StatTile icon={Clock} label="Expiring soon" value={summary.expiringSoon} tone="warn" />
                )}
            </div>

            <section className="panel">
                <div className="panel-head">
                    <h2>Your courses</h2>
                </div>

                {assignments.length === 0 ? (
                    <div className="empty-state">
                        <BookOpen size={28} aria-hidden="true" />
                        <p>No training is assigned to you yet.</p>
                        <Link className="text-link" to="/catalog">Browse the course catalog</Link>
                    </div>
                ) : (
                    <ul className="assignment-list">
                        {assignments.map((assignment) => {
                            const percent = assignment.progress.completionPercent;
                            const done = assignment.progress.isComplete;
                            return (
                                <li key={assignment.enrollmentId} className={`assignment ${done ? 'is-done' : ''}`}>
                                    <div className="assignment-main">
                                        <h3>{assignment.courseTitle}</h3>
                                        <p className="assignment-meta">
                                            {assignment.source === 'CORPORATE' ? 'Assigned by your employer' : 'Self-enrolled'}
                                            {assignment.dueAt && ` · Due ${formatDate(assignment.dueAt)}`}
                                            {assignment.requiresAnnualRetraining && ' · Renews annually'}
                                        </p>

                                        <div
                                            className="progress-track"
                                            role="progressbar"
                                            aria-valuenow={percent}
                                            aria-valuemin={0}
                                            aria-valuemax={100}
                                            aria-label={`${assignment.courseTitle} progress`}
                                        >
                                            <span className={`progress-fill ${done ? 'done' : ''}`} style={{ width: `${percent}%` }} />
                                        </div>
                                        <p className="progress-caption">
                                            {done
                                                ? 'Complete'
                                                : assignment.progress.nextModule
                                                    ? `${percent}% · Next: ${assignment.progress.nextModule}`
                                                    : `${percent}% complete`}
                                        </p>
                                    </div>

                                    <div className="assignment-actions">
                                        {assignment.overdue && <span className="pill pill-bad">Overdue</span>}
                                        {assignment.expiringSoon && <span className="pill pill-warn">Expiring</span>}

                                        {assignment.certificate ? (
                                            <Link className="button ghost" to={`/certificates/${assignment.certificate.certCode}`}>
                                                <Award size={16} aria-hidden="true" /> Certificate
                                            </Link>
                                        ) : (
                                            <Link className="button" to={`/training/${assignment.courseId}`}>
                                                {percent > 0 ? 'Continue' : 'Start'} <ArrowRight size={16} aria-hidden="true" />
                                            </Link>
                                        )}
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </section>
        </div>
    );
}

export default PersonalDashboardPage;
