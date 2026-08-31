import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    Award, Users, BookOpen, TrendingUp, Plus, Download, AlertTriangle, Building2, DollarSign,
} from 'lucide-react';
import api from '../services/api';
import { errorMessage } from '../lib/api-client';
import { LoadingScreen } from '../components/Common/LoadingScreen';
import { useNotification } from '../context/NotificationContext';
import '../styles/adminConsole.css';

const shortDate = (iso) =>
    new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase();

// Cents in, dollars out. Whole dollars above $1,000 so the metric row stays
// scannable; cents shown below that, where they are the difference between
// one sale and none.
const money = (cents) => {
    const dollars = (Number(cents) || 0) / 100;
    return dollars.toLocaleString('en-US', {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: dollars >= 1000 ? 0 : 2,
    });
};

const fullDate = (value) =>
    value ? new Date(value).toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', year: 'numeric' }) : '—';

const MetricCard = ({ icon: Icon, label, value, caption }) => (
    <article className="metric-card">
        <header>
            <h2>{label}</h2>
            <Icon size={18} aria-hidden="true" />
        </header>
        <p className="metric-value">{value}</p>
        <p className="metric-caption">{caption}</p>
    </article>
);

/**
 * Certificates issued per day, drawn as a small column chart.
 *
 * Hand-drawn rather than pulled from a chart library: seven columns and a
 * baseline do not justify the dependency, and this keeps the operator console
 * out of the heaviest shared bundle.
 */
const IssuanceChart = ({ series }) => {
    const peak = Math.max(1, ...series.map((point) => point.total));
    const totalIssued = series.reduce((sum, point) => sum + point.total, 0);

    return (
        <section className="panel chart-panel">
            <div className="panel-head">
                <div>
                    <h2>Certificates issued</h2>
                    <p className="panel-sub">Last 7 days &middot; updates as certificates are generated</p>
                </div>
                <span className="chart-legend"><i aria-hidden="true" /> Issuance volume</span>
            </div>

            {totalIssued === 0 ? (
                <div className="chart-empty">
                    <p>No certificates issued in the last seven days.</p>
                </div>
            ) : (
                <div className="chart" role="img"
                    aria-label={`Certificates issued per day: ${series.map((p) => `${shortDate(p.date)} ${p.total}`).join(', ')}`}>
                    {series.map((point) => (
                        <div className="chart-col" key={point.date}>
                            <span className="chart-count">{point.total > 0 ? point.total : ''}</span>
                            <span className="chart-bar" style={{ height: `${(point.total / peak) * 100}%` }} />
                            <span className="chart-label">{shortDate(point.date)}</span>
                        </div>
                    ))}
                </div>
            )}
        </section>
    );
};

/**
 * The Verge operator console.
 *
 * Deliberately not a learner view: Verge staff run the platform, they do not
 * take training on it. Nothing here concerns the signed-in person's own
 * progress, and there is no enrolment path.
 */
export function PlatformStatsPage() {
    const { notify } = useNotification();
    const [stats, setStats] = useState(null);
    const [error, setError] = useState(null);

    useEffect(() => {
        let cancelled = false;
        api.platformStats()
            .then((data) => { if (!cancelled) setStats(data); })
            .catch((err) => { if (!cancelled) setError(errorMessage(err, 'We could not load the console.')); });
        return () => { cancelled = true; };
    }, []);

    const handleReport = () => {
        // Platform-wide export is per-organization by design, so this points at
        // the place where an organization is chosen rather than dumping every
        // customer's records into one file.
        notify({
            type: 'info',
            message: 'Training records export from a customer’s own workspace. Open an organization to download its audit file.',
        });
    };

    if (error) {
        return <div className="page-state error"><AlertTriangle size={24} aria-hidden="true" /><p>{error}</p></div>;
    }
    if (!stats) return <LoadingScreen message="Loading the console…" />;

    return (
        <div className="admin-console">
            <header className="console-head">
                <div>
                    <p className="eyebrow">Verge operations</p>
                    <h1>Dashboard</h1>
                </div>
                <div className="head-actions">
                    <button type="button" className="button ghost" onClick={handleReport}>
                        <Download size={16} aria-hidden="true" /> Download report
                    </button>
                    <Link className="button" to="/courses?new=1">
                        <Plus size={16} aria-hidden="true" /> Create course
                    </Link>
                </div>
            </header>

            <div className="metric-row">
                <MetricCard
                    icon={Award}
                    label="Certificates issued"
                    value={stats.certificatesIssued}
                    caption={`+${stats.newCertificatesThisMonth} in the last 30 days`}
                />
                <MetricCard
                    icon={Users}
                    label="Active employees"
                    value={stats.activeLearners}
                    caption={`+${stats.newLearnersThisMonth} joined in the last 30 days`}
                />
                <MetricCard
                    icon={Building2}
                    label="Organizations"
                    value={stats.organizations}
                    caption="Employers with a Verge workspace"
                />
                <MetricCard
                    icon={BookOpen}
                    label="Published courses"
                    value={stats.publishedCourses}
                    caption="Live in the catalog"
                />
                <MetricCard
                    icon={DollarSign}
                    label="Course revenue"
                    value={money(stats.revenueUsdCents)}
                    caption={`${money(stats.revenueThisMonthUsdCents)} in the last 30 days · ${stats.entitlementsSold} purchases`}
                />
                <MetricCard
                    icon={TrendingUp}
                    label="Completion rate"
                    value={`${stats.completionRate}%`}
                    caption="All courses, all employees"
                />
            </div>

            <div className="console-split">
                <IssuanceChart series={stats.certificatesByDay} />

                <section className="panel">
                    <div className="panel-head">
                        <div>
                            <h2>Recent activity</h2>
                            <p className="panel-sub">Latest assessments across every organization</p>
                        </div>
                    </div>

                    {stats.recentActivity.length === 0 ? (
                        <div className="empty-state"><p>No one has taken an assessment yet.</p></div>
                    ) : (
                        <ul className="activity-list">
                            {stats.recentActivity.map((row) => (
                                <li key={row.id}>
                                    <div className="activity-main">
                                        <strong>{row.learnerName}</strong>
                                        <span>{row.courseTitle}</span>
                                        {row.organizationName && <span className="activity-org">{row.organizationName}</span>}
                                    </div>
                                    <div className="activity-meta">
                                        <span className={`pill ${row.passed ? 'pill-good' : 'pill-bad'}`}>
                                            {row.passed ? 'Passed' : 'Failed'}
                                        </span>
                                        <time dateTime={row.attemptedAt}>{fullDate(row.attemptedAt)}</time>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            </div>

            <section className="panel">
                <div className="panel-head">
                    <h2>Recent organizations</h2>
                    <Link className="text-link" to="/users">Manage accounts</Link>
                </div>

                {stats.recentOrganizations.length === 0 ? (
                    <div className="empty-state"><p>No organizations have signed up yet.</p></div>
                ) : (
                    <div className="scroller">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th scope="col">Company</th>
                                    <th scope="col">Status</th>
                                    <th scope="col">Employees</th>
                                    <th scope="col">Seats</th>
                                    <th scope="col">Requested</th>
                                </tr>
                            </thead>
                            <tbody>
                                {stats.recentOrganizations.map((org) => (
                                    <tr key={org.id}>
                                        <th scope="row">{org.name}</th>
                                        <td>
                                            <span className={`pill ${org.status === 'ACTIVE' ? 'pill-good' : 'pill-warn'}`}>
                                                {org.status.toLowerCase()}
                                            </span>
                                        </td>
                                        <td>{org.employeeCount || '—'}</td>
                                        <td>{org.seatsPurchased || 'Not set'}</td>
                                        <td>{fullDate(org.createdAt)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        </div>
    );
}

export default PlatformStatsPage;
