import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Mail, Calendar, Shield, Edit2 } from 'lucide-react';
import api from '../services/api';
import '../styles/studentProfile.css';

export const StudentProfilePage = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const [student, setStudent] = useState(null);
    const [certificates, setCertificates] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        fetchStudent();
    }, [id]);

    const fetchStudent = async () => {
        try {
            const [userResponse, certsResponse] = await Promise.all([
                api.getUser(id),
                api.getUserCertificates(id)
            ]);
            setStudent(userResponse.data);
            setCertificates(certsResponse.data || []);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    const getInitials = (name) => {
        if (!name) return '?';
        return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
    };

    const formatDate = (dateString) => {
        if (!dateString) return '-';
        const date = new Date(dateString);
        return date.toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    };

    if (loading) return <div className="loading">Loading student profile...</div>;
    if (error) return <div className="error">Error: {error}</div>;
    if (!student) return <div className="error">Student not found</div>;

    return (
        <div className="student-profile-page">
            <button className="back-btn" onClick={() => navigate('/students')}>
                <ArrowLeft size={20} />
                Back to Students
            </button>

            <div className="profile-card">
                <div className="profile-header">
                    <div className="profile-avatar">
                        {getInitials(student.name)}
                    </div>
                    <div className="profile-title">
                        <h1>{student.name || 'No Name'}</h1>
                        <span className={`role-badge ${student.role}`}>
                            {student.role === 'admin' ? 'Admin' : 'Student'}
                        </span>
                    </div>
                    <button className="edit-profile-btn" onClick={() => navigate(`/students`)}>
                        <Edit2 size={18} />
                        Edit Profile
                    </button>
                </div>

                <div className="profile-details">
                    <div className="detail-item">
                        <div className="detail-icon">
                            <Mail size={20} />
                        </div>
                        <div className="detail-content">
                            <span className="detail-label">Email Address</span>
                            <span className="detail-value">{student.email}</span>
                        </div>
                    </div>

                    <div className="detail-item">
                        <div className="detail-icon">
                            <Shield size={20} />
                        </div>
                        <div className="detail-content">
                            <span className="detail-label">Role</span>
                            <span className="detail-value">{student.role === 'admin' ? 'Administrator' : 'Student'}</span>
                        </div>
                    </div>

                    <div className="detail-item">
                        <div className="detail-icon">
                            <Calendar size={20} />
                        </div>
                        <div className="detail-content">
                            <span className="detail-label">Joined</span>
                            <span className="detail-value">{formatDate(student.created_at)}</span>
                        </div>
                    </div>

                    <div className="detail-item">
                        <div className="detail-icon">
                            <Calendar size={20} />
                        </div>
                        <div className="detail-content">
                            <span className="detail-label">Last Updated</span>
                            <span className="detail-value">{formatDate(student.updated_at)}</span>
                        </div>
                    </div>
                </div>

                <div className="profile-section-title">
                    <h2>Training Certificates</h2>
                </div>

                {certificates.length === 0 ? (
                    <div className="no-certificates">
                        <Shield className="text-gray-300 mb-2" size={48} />
                        <p>No certificates earned yet.</p>
                    </div>
                ) : (
                    <div className="certificates-grid">
                        {certificates.map(cert => (
                            <div key={cert.id} className="certificate-card-small" onClick={() => window.open(`/guard/certificate/${cert.course_id}?userId=${student.id}`, '_blank')}>
                                <div className="cert-icon">
                                    <Shield size={24} />
                                </div>
                                <div className="cert-info">
                                    <h4>{cert.course_title}</h4>
                                    <span className="cert-number">{cert.certificate_number}</span>
                                    <span className="cert-date">{formatDate(cert.created_at)}</span>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
};
