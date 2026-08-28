import React, { useEffect, useState } from 'react';
import { Users, Building2, BookOpen, Award, FileText, AlertTriangle } from 'lucide-react';
import api from '../services/api';
import { errorMessage } from '../lib/api-client';
import { LoadingScreen } from '../components/Common/LoadingScreen';
import '../styles/dashboard.css';

const formatDate = (value) =>
    value ? new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';

/** Verge staff overview. Platform-wide by design — this is the operator's view. */
export function PlatformStatsPage() {
    const [stats, setStats] = useState(null);
    const [error, setError] = useState(null);

    useEffect(() => {
        let cancelled = false;
        api.platformStats()
            .then((data) => { if (!cancelled) setStats(data); })
            .catch((err) => { if (!cancelled) setError(errorMessage(err, 'We could not load platform stats.')); });
        return () => { cancelled = true; };
    }, []);

    if (error) {
        return <div className="page-state error"><AlertTriangle size={24} aria-hidden="true" /><p>{error}</p></div>;
    }
    if (!stats) return <LoadingScreen message="Loading platform overview…" />;

    return (
        <div className="dashboard">
            <header className="dashboard-head">
                <div>
                    <p className="eyebrow">Verge operations</p>
                    <h1>Platform overview</h1>
                </div>
            </header>

            <div className="stat-row">
                <div className="stat-tile"><Users size={18} aria-hidden="true" />
                    <span className="stat-value">{stats.activeEmployees}</span><span className="stat-label">Active people</span></div>
                <div className="stat-tile"><Building2 size={18} aria-hidden="true" />
                    <span className="stat-value">{stats.organizations}</span><span className="stat-label">Organizations</span></div>
                <div className="stat-tile"><BookOpen size={18} aria-hidden="true" />
                    <span className="stat-value">{stats.publishedCourses}</span><span className="stat-label">Published courses</span></div>
                <div className="stat-tile tone-good"><Award size={18} aria-hidden="true" />
                    <span className="stat-value">{stats.certificatesIssued}</span><span className="stat-label">Certificates</span></div>
                <div className="stat-tile"><FileText size={18} aria-hidden="true" />
                    <span className="stat-value">{stats.trainingRecords}</span><span className="stat-label">Training records</span></div>
                <div className="stat-tile"><Award size={18} aria-hidden="true" />
                    <span className="stat-value">{stats.completionRate}%</span><span className="stat-label">Completion rate</span></div>
            </div>

            <div className="two-column">
                <section className="panel">
                    <div className="panel-head"><h2>Recent organizations</h2></div>
                    <div className="scroller">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th scope="col">Company</th>
                                    <th scope="col">Status</th>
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
                                        <td>{org.seatsPurchased || '—'}</td>
                                        <td>{formatDate(org.createdAt)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </section>

                <section className="panel">
                    <div className="panel-head"><h2>Recent signups</h2></div>
                    <div className="scroller">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th scope="col">Name</th>
                                    <th scope="col">Type</th>
                                    <th scope="col">Joined</th>
                                </tr>
                            </thead>
                            <tbody>
                                {stats.recentSignups.map((person) => (
                                    <tr key={person.id}>
                                        <th scope="row">{person.fullName}<span className="cell-sub">{person.email}</span></th>
                                        <td>{person.accountType === 'CORPORATE' ? 'Corporate' : 'Personal'}</td>
                                        <td>{formatDate(person.createdAt)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </section>
            </div>
        </div>
    );
}

export default PlatformStatsPage;
