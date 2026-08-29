import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
    Users, ShieldCheck, AlertTriangle, FileText, MessageSquare, Download,
    Send, TrendingUp, Briefcase, UserPlus,
} from 'lucide-react';
import api from '../services/api';
import { errorMessage } from '../lib/api-client';
import { LoadingScreen } from '../components/Common/LoadingScreen';
import { useNotification } from '../context/NotificationContext';
import '../styles/adminConsole.css';
import '../styles/dashboard.css';
import '../styles/corporate.css';

const formatDate = (value) =>
    value ? new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';

const HealthMeter = ({ health }) => {
    if (!health) return null;
    return (
        <section className="panel health-panel">
            <div className="panel-head">
                <h2>Compliance health</h2>
                <span className={`health-score band-${health.band}`}>{health.score}<small>/100</small></span>
            </div>

            <ul className="factor-list">
                {health.factors.map((factor) => (
                    <li key={factor.key}>
                        <div className="factor-label">
                            <span>{factor.label}</span>
                            <span className="factor-points">{factor.points}/{factor.weight}</span>
                        </div>
                        <div
                            className="progress-track slim"
                            role="progressbar"
                            aria-valuenow={Math.round(factor.ratio * 100)}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-label={factor.label}
                        >
                            <span className="progress-fill" style={{ width: `${factor.ratio * 100}%` }} />
                        </div>
                    </li>
                ))}
            </ul>

            {health.consultationSignals?.length > 0 && (
                <div className="consult-note">
                    <TrendingUp size={18} aria-hidden="true" />
                    <div>
                        <strong>Worth a closer look</strong>
                        <ul>
                            {health.consultationSignals.map((signal) => <li key={signal}>{signal}</li>)}
                        </ul>
                        <p>
                            Spade Security Services runs on-site physical vulnerability assessments for
                            employers with these gaps. <a href="mailto:academy@spadesecurityservices.com">Ask for a consultation</a>.
                        </p>
                    </div>
                </div>
            )}
        </section>
    );
};

/**
 * The corporate dashboard: the employer's view of their workforce.
 *
 * Kept deliberately separate from the personal dashboard — this answers "is my
 * company compliant", not "what do I still have to do".
 */
export function CorporateDashboardPage() {
    const { notify } = useNotification();
    const [data, setData] = useState(null);
    const [health, setHealth] = useState(null);
    const [error, setError] = useState(null);
    const [sending, setSending] = useState(false);
    const [exporting, setExporting] = useState(false);

    const load = useCallback(async () => {
        try {
            const [dashboard, healthData] = await Promise.all([
                api.corporateDashboard(),
                api.complianceHealth().catch(() => null),
            ]);
            setData(dashboard);
            setHealth(healthData);
        } catch (err) {
            setError(errorMessage(err, 'We could not load your workforce dashboard.'));
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    const handleReminders = async () => {
        setSending(true);
        try {
            const result = await api.sendReminders();
            notify({ type: result.sent > 0 ? 'success' : 'info', message: result.message });
        } catch (err) {
            notify({ type: 'error', message: errorMessage(err, 'Reminders could not be sent.') });
        } finally {
            setSending(false);
        }
    };

    const handleExport = async () => {
        setExporting(true);
        try {
            const blob = await api.exportRecords();
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `verge-training-records-${new Date().toISOString().slice(0, 10)}.csv`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            URL.revokeObjectURL(url);
            notify({ type: 'success', message: 'Your audit export has been downloaded.' });
        } catch (err) {
            notify({ type: 'error', message: errorMessage(err, 'The export could not be produced.') });
        } finally {
            setExporting(false);
        }
    };

    if (error) {
        return (
            <div className="page-state error">
                <AlertTriangle size={24} aria-hidden="true" />
                <p>{error}</p>
            </div>
        );
    }

    if (!data) return <LoadingScreen message="Loading your workforce…" />;

    const { organization, summary, writtenPlan, byJobTitle, needsAttention } = data;

    return (
        <div className="admin-console corporate-dashboard">
            <header className="console-head">
                <div>
                    <p className="eyebrow">Workforce compliance</p>
                    <h1>{organization.name}</h1>
                    <p className="page-sub">
                        {organization.seatsPurchased > 0
                            ? `${organization.seatsUsed} of ${organization.seatsPurchased} seats assigned`
                            : 'No seats activated yet'}
                    </p>
                    <div className="console-tags">
                        <span className={`pill ${organization.status === 'ACTIVE' ? 'pill-good' : 'pill-warn'}`}>
                            {organization.status === 'ACTIVE' ? 'Active' : 'Awaiting activation'}
                        </span>
                        {organization.seatsPurchased === 0 && (
                            <span className="pill pill-warn">Inviting is paused until seats are added</span>
                        )}
                    </div>
                </div>
                <div className="head-actions">
                    <button type="button" className="button ghost" onClick={handleExport} disabled={exporting}>
                        <Download size={16} aria-hidden="true" /> {exporting ? 'Preparing…' : 'Export records'}
                    </button>
                    <button type="button" className="button" onClick={handleReminders} disabled={sending}>
                        <Send size={16} aria-hidden="true" /> {sending ? 'Sending…' : 'Send reminders'}
                    </button>
                </div>
            </header>

            {!writtenPlan?.published && (
                <div className="callout callout-action">
                    <FileText size={20} aria-hidden="true" />
                    <div>
                        <strong>Publish your Workplace Violence Prevention Plan</strong>
                        <p>
                            SB 553 training is only valid once employees have been trained on your own written
                            plan. Until you publish it, your team cannot complete their training.
                        </p>
                    </div>
                    <Link className="button" to="/employer/plan">Upload the plan</Link>
                </div>
            )}

            <div className="metric-row">
                <article className="metric-card">
                    <header><h2>People</h2><Users size={17} aria-hidden="true" /></header>
                    <p className="metric-value">{summary.people}</p>
                    <p className="metric-caption">On your roster</p>
                </article>
                <article className={`metric-card${summary.completionRate >= 90 ? ' tone-good' : ''}`}>
                    <header><h2>Completion</h2><ShieldCheck size={17} aria-hidden="true" /></header>
                    <p className="metric-value">{summary.completionRate}%</p>
                    <p className="metric-caption">Verified against runtime</p>
                </article>
                <article className={`metric-card${summary.overdue > 0 ? ' tone-bad' : ''}`}>
                    <header><h2>Overdue</h2><AlertTriangle size={17} aria-hidden="true" /></header>
                    <p className="metric-value">{summary.overdue}</p>
                    <p className="metric-caption">{summary.overdue > 0 ? 'Past a due date' : 'Nobody is late'}</p>
                </article>
                <article className={`metric-card${summary.planOutstanding > 0 ? ' tone-warn' : ''}`}>
                    <header><h2>Plan unsigned</h2><FileText size={17} aria-hidden="true" /></header>
                    <p className="metric-value">{summary.planOutstanding}</p>
                    <p className="metric-caption">Blocks their training</p>
                </article>
                <article className={`metric-card${summary.openQuestions > 0 ? ' tone-warn' : ''}`}>
                    <header><h2>Open questions</h2><MessageSquare size={17} aria-hidden="true" /></header>
                    <p className="metric-value">{summary.openQuestions}</p>
                    <p className="metric-caption">Awaiting your contact</p>
                </article>
                <article className={`metric-card${summary.awaitingSetup > 0 ? ' tone-warn' : ''}`}>
                    <header><h2>Not signed up</h2><UserPlus size={17} aria-hidden="true" /></header>
                    <p className="metric-value">{summary.awaitingSetup}</p>
                    <p className="metric-caption">Invited, never opened</p>
                </article>
            </div>

            <div className="two-column">
                <section className="panel">
                    <div className="panel-head">
                        <h2><Briefcase size={18} aria-hidden="true" /> Completion by job title</h2>
                    </div>

                    {byJobTitle.length === 0 ? (
                        <div className="empty-state"><p>No assignments yet.</p></div>
                    ) : (
                        <div className="scroller">
                            <table className="data-table">
                                <thead>
                                    <tr>
                                        <th scope="col">Job title</th>
                                        <th scope="col">People</th>
                                        <th scope="col">Assigned</th>
                                        <th scope="col">Complete</th>
                                        <th scope="col">Overdue</th>
                                        <th scope="col">Rate</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {byJobTitle.map((row) => {
                                        const rate = row.assigned > 0 ? Math.round((row.complete / row.assigned) * 100) : 0;
                                        return (
                                            <tr key={row.jobTitle}>
                                                <th scope="row">{row.jobTitle}</th>
                                                <td>{row.people}</td>
                                                <td>{row.assigned}</td>
                                                <td>{row.complete}</td>
                                                <td className={row.overdue > 0 ? 'cell-bad' : ''}>{row.overdue}</td>
                                                <td>
                                                    <div className="inline-meter">
                                                        <span style={{ width: `${rate}%` }} />
                                                        <em>{rate}%</em>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </section>

                <HealthMeter health={health} />
            </div>

            <section className="panel">
                <div className="panel-head">
                    <h2>Needs attention</h2>
                    <Link className="text-link" to="/employer/roster">View the full roster</Link>
                </div>

                {needsAttention.length === 0 ? (
                    <div className="empty-state">
                        <ShieldCheck size={28} aria-hidden="true" />
                        <p>Everyone is on track. Nothing needs chasing right now.</p>
                    </div>
                ) : (
                    <div className="scroller">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th scope="col">Employee</th>
                                    <th scope="col">Job title</th>
                                    <th scope="col">Status</th>
                                    <th scope="col">Outstanding</th>
                                </tr>
                            </thead>
                            <tbody>
                                {needsAttention.map((person) => (
                                    <tr key={person.userId}>
                                        <th scope="row">{person.fullName}</th>
                                        <td>{person.jobTitle || '—'}</td>
                                        <td>
                                            {person.awaitingSetup && <span className="pill pill-warn">Not signed up</span>}
                                            {person.planSignedOff === false && <span className="pill pill-warn">Plan unsigned</span>}
                                            {person.overdue > 0 && <span className="pill pill-bad">{person.overdue} overdue</span>}
                                        </td>
                                        <td>{person.outstanding}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            {writtenPlan?.published && (
                <p className="footnote">
                    Current written plan: <strong>{writtenPlan.title}</strong> ({writtenPlan.versionLabel}),
                    published {formatDate(writtenPlan.publishedAt)}. {summary.planSignedOff} of {summary.people} have signed off.
                </p>
            )}
        </div>
    );
}

export default CorporateDashboardPage;
