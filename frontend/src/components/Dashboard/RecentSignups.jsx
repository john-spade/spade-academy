import React, { useEffect, useState } from 'react';
import api from '../../services/api';
import { BookOpen, User } from 'lucide-react';

export const RecentSignups = () => {
    const [activity, setActivity] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchActivity = async () => {
            try {
                const response = await api.getRecentActivity();
                // Ensure response is an array before setting state
                const data = Array.isArray(response) ? response : (response.data || []);
                setActivity(data);
            } catch (error) {
                console.error('Failed to load recent activity', error);
                setActivity([]);
            } finally {
                setLoading(false);
            }
        };

        fetchActivity();
    }, []);

    const formatTime = (dateString) => {
        if (!dateString) return 'Just now';
        const date = new Date(dateString);
        return date.toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    };

    const getInitials = (name) => {
        return name
            .split(' ')
            .map(word => word[0])
            .join('')
            .toUpperCase()
            .substring(0, 2);
    };

    return (
        <div className="signups-section">
            <h3 className="section-title">Recent Training Activity</h3>
            <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                Latest completed lessons by guards.
            </p>

            <div className="signups-list">
                {loading ? (
                    <div className="loading-state">Loading activity...</div>
                ) : activity.length > 0 ? (
                    activity.map((item, index) => (
                        <div key={index} className="signup-item" style={{ alignItems: 'flex-start' }}>
                            <div className="signup-user">
                                <div className="signup-avatar" style={{ backgroundColor: '#e0f2fe', color: '#0369a1' }}>
                                    {getInitials(item.user_name || 'Guard')}
                                </div>
                                <div className="signup-details">
                                    <span className="signup-name">{item.user_name}</span>
                                    <span className="signup-email" style={{ fontSize: '0.75rem' }}>{item.user_email}</span>
                                </div>
                            </div>
                            <div className="signup-amount" style={{ color: 'var(--text-primary)', fontSize: '0.875rem', textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                                <span style={{ fontWeight: 600, color: '#d97706', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                    <BookOpen size={12} /> {item.lesson_title}
                                </span>
                                <span style={{ fontSize: '0.75rem', color: '#6b7280', fontWeight: 400 }}>
                                    {formatTime(item.completed_at)}
                                </span>
                            </div>
                        </div>
                    ))
                ) : (
                    <div className="empty-state">No recent activity</div>
                )}
            </div>
        </div>
    );
};
