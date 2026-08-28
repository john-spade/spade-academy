import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import { Search, Mail, ChevronRight } from 'lucide-react';
import '../styles/adminCertificates.css';

export const AdminCertificatesPage = () => {
    const navigate = useNavigate();
    const [certificates, setCertificates] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');

    useEffect(() => {
        fetchData();
    }, []);

    const fetchData = async () => {
        try {
            const [usersResponse, certsResponse] = await Promise.all([
                api.getUsers(),
                api.getAdminCertificates()
            ]);

            const guards = (usersResponse.data || []).filter(u => u.role !== 'admin');
            const allCerts = certsResponse.data || [];

            // Map certificates to guards
            const guardsWithCerts = guards.map(guard => {
                const guardCerts = allCerts.filter(c => c.user_id === guard.id);
                return {
                    ...guard,
                    certificates: guardCerts,
                    lastCertificateDate: guardCerts.length > 0 ? guardCerts[0].created_at : null
                };
            });

            setCertificates(guardsWithCerts);
        } catch (error) {
            console.error('Failed to fetch data', error);
        } finally {
            setLoading(false);
        }
    };

    const filteredGuards = certificates.filter(guard =>
        (guard.name && guard.name.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (guard.email && guard.email.toLowerCase().includes(searchTerm.toLowerCase()))
    );

    if (loading) return <div className="certificates-loading">Loading certificates...</div>;

    return (
        <div className="admin-certificates-page">
            <div className="admin-certificates-header">
                <div>
                    <h1>Guard Certificates</h1>
                    <p>View all training certifications issued to guards.</p>
                </div>
            </div>

            {/* Search */}
            <div className="certificates-search-container">
                <Search className="search-icon" size={20} />
                <input
                    type="text"
                    placeholder="Search guards by name or email..."
                    className="certificates-search-input"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                />
            </div>

            {/* Guard List */}
            <div className="guards-list-container">
                {filteredGuards.length === 0 ? (
                    <div className="guards-list-empty">
                        {searchTerm ? 'No guards found matching your search.' : 'No guards found.'}
                    </div>
                ) : (
                    <div className="guards-list">
                        {filteredGuards.map((guard) => (
                            <div
                                key={guard.id}
                                className="guard-item"
                                onClick={() => navigate(`/students/${guard.id}`)}
                            >
                                <div className="guard-info">
                                    <div className="guard-avatar">
                                        {guard.name ? guard.name.charAt(0).toUpperCase() : '?'}
                                    </div>
                                    <div className="guard-details">
                                        <h3>{guard.name}</h3>
                                        <div className="guard-email">
                                            <Mail size={12} /> {guard.email}
                                        </div>
                                    </div>
                                </div>
                                <div className="guard-stats">
                                    <div className="guard-stats-text">
                                        <div className="certificates-count">
                                            {guard.certificates.length} Certificate{guard.certificates.length !== 1 ? 's' : ''}
                                        </div>
                                        {guard.lastCertificateDate && (
                                            <div className="last-certificate-date">
                                                Last: {new Date(guard.lastCertificateDate).toLocaleDateString()}
                                            </div>
                                        )}
                                    </div>
                                    <ChevronRight size={20} className="chevron-icon" />
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
};
