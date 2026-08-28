import React, { useState, useEffect } from 'react';
import { Award, Users, BookOpen, Activity, Download, Plus } from 'lucide-react';
import { StatsCard } from '../components/Dashboard/StatsCard';
import { RecentSignups } from '../components/Dashboard/RecentSignups';
import { Modal } from '../components/Common/Modal';
import { CreateCourseForm } from '../components/Dashboard/CreateCourseForm';
import { CertificatesChart } from '../components/Dashboard/CertificatesChart';
import api from '../services/api';
import '../styles/dashboard.css';

export const DashboardPage = () => {
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [stats, setStats] = useState({
        total_certificates: 0,
        new_certificates_last_30_days: 0,
        active_guards: 0,
        total_courses: 0,
        completion_rate: 0
    });
    const [loading, setLoading] = useState(true);

    const [error, setError] = useState(null);

    useEffect(() => {
        const fetchStats = async () => {
            try {
                const response = await api.getDashboardStats();
                if (response?.error) {
                    setError('Backend Error: ' + response.error);
                }
                // Ensure we merge with defaults to avoid undefined
                setStats(prev => ({ ...prev, ...response }));
            } catch (err) {
                console.error('Failed to fetch dashboard stats:', err);
                setError('Network/API Error: ' + err.message);
            } finally {
                setLoading(false);
            }
        };

        fetchStats();
    }, []);

    const handleCreateCourse = (data) => {
        // API Call would go here
        console.log('Sending to API:', data);
        setIsModalOpen(false);
    };

    return (
        <div className="dashboard-page">
            <div className="flex items-center justify-between mb-8" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
                <h1 style={{ fontSize: '1.875rem', fontWeight: '700' }}>Dashboard</h1>
                <div style={{ display: 'flex', gap: '0.75rem' }}>
                    <button className="btn-secondary" style={{ padding: '0.5rem 1rem', background: 'white', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', fontWeight: '500', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <Download size={16} />
                        Download Report
                    </button>
                    <button
                        className="btn-primary"
                        onClick={() => setIsModalOpen(true)}
                        style={{ padding: '0.5rem 1rem', background: 'var(--primary)', color: 'white', border: 'none', borderRadius: 'var(--radius-md)', fontWeight: '500', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
                    >
                        <Plus size={16} />
                        Create Course
                    </button>
                </div>
            </div>

            {error && (
                <div style={{ padding: '1rem', marginBottom: '2rem', backgroundColor: '#fee2e2', color: '#991b1b', borderRadius: '8px', border: '1px solid #fecaca' }}>
                    <strong>Error loading stats:</strong> {error}
                    <br />
                    <small>Please check if backend files were uploaded correctly.</small>
                </div>
            )}

            <div className="dashboard-grid">
                {/* Stats Row */}
                <div className="stats-row">
                    <StatsCard
                        title="Certificates Issued"
                        value={stats.total_certificates}
                        trend={`+${stats.new_certificates_last_30_days} last 30 days`}
                        trendIsPositive={true}
                        icon={Award}
                    />
                    <StatsCard
                        title="Active Guards"
                        value={stats.active_guards}
                        trend="Active Trainees"
                        trendIsPositive={true}
                        icon={Users}
                    />
                    <StatsCard
                        title="Total Courses"
                        value={stats.total_courses}
                        trend="Published Content"
                        trendIsPositive={true}
                        icon={BookOpen}
                    />
                    <StatsCard
                        title="Completion Rate"
                        value={`${stats.completion_rate}%`}
                        trend="Overall Progress"
                        trendIsPositive={true}
                        icon={Activity}
                    />
                </div>

                {/* Main Content Split */}
                <div className="dashboard-bottom">
                    {/* Chart Section */}
                    <div className="chart-section">
                        <h3 className="section-title">Certificates Issued (Last 7 Days)</h3>
                        <div className="chart-container" style={{ marginTop: '1rem' }}>
                            <CertificatesChart />
                        </div>
                    </div>

                    {/* Recent Signups */}
                    <RecentSignups />
                </div>
            </div>

            {/* Create Course Modal */}
            <Modal
                isOpen={isModalOpen}
                onClose={() => setIsModalOpen(false)}
                title="Create New Course"
            >
                <CreateCourseForm
                    onSubmit={handleCreateCourse}
                    onCancel={() => setIsModalOpen(false)}
                />
            </Modal>
        </div>
    );
};
