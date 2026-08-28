import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { Printer, ArrowLeft } from 'lucide-react';
import ReactConfetti from 'react-confetti';
import '../styles/certificate.css';

export const CertificatePage = () => {
    const { courseSlug } = useParams();
    const { user } = useAuth();
    const navigate = useNavigate();
    const [targetUser, setTargetUser] = useState(null);
    const [course, setCourse] = useState(null);
    const [loading, setLoading] = useState(true);
    const [certificateNumber, setCertificateNumber] = useState('');
    const searchParams = new URLSearchParams(window.location.search);
    const queryUserId = searchParams.get('userId');

    useEffect(() => {
        const fetchCertificateData = async () => {
            try {
                // Determine target user
                let currentTargetUser = user;

                // If admin viewing another user
                if (queryUserId && user && user.role === 'admin') {
                    if (queryUserId !== user.id.toString()) {
                        try {
                            const userRes = await api.getAuthUser(queryUserId);
                            currentTargetUser = userRes.data;
                        } catch (e) {
                            console.error("Failed to fetch target user", e);
                        }
                    }
                }
                setTargetUser(currentTargetUser);

                // Fetch course
                const coursesResponse = await api.getCourses();
                if (coursesResponse.data) {
                    const generateSlug = (title) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
                    const foundCourse = coursesResponse.data.find(c =>
                        c.id.toString() === courseSlug || generateSlug(c.title) === courseSlug
                    );

                    if (foundCourse) {
                        setCourse(foundCourse);

                        // Generate certificate number: SPD + year + month + random 4 digits
                        const now = new Date();
                        const year = now.getFullYear().toString().slice(-2);
                        const month = String(now.getMonth() + 1).padStart(2, '0');
                        const random = Math.floor(1000 + Math.random() * 9000);
                        setCertificateNumber(`SPD${year}${month}${random}`);

                        // Attempt to generate/check certificate for the target user
                        try {
                            if (currentTargetUser && currentTargetUser.id) {
                                await api.generateCertificate(foundCourse.id, currentTargetUser.id);
                            }
                        } catch (err) {
                            console.error('Certificate check failed', err);
                        }
                    }
                }
            } catch (error) {
                console.error('Failed to load certificate data', error);
            } finally {
                setLoading(false);
            }
        };

        if (user) {
            fetchCertificateData();
        }
    }, [courseSlug, user, queryUserId]);

    const handlePrint = () => {
        window.print();
    };

    if (loading) return <div className="certificate-loading">Loading certificate...</div>;
    if (!course) return <div className="certificate-error">Certificate not found</div>;

    const completionDate = new Date().toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
    });

    const recipientName = targetUser?.name || targetUser?.username || 'Guard Name';

    return (
        <div className="certificate-page">
            <ReactConfetti
                width={window.innerWidth}
                height={window.innerHeight}
                recycle={true}
                numberOfPieces={200}
                gravity={0.2}
            />
            <div className="no-print certificate-actions">
                <button className="btn btn-secondary" onClick={() => navigate('/guard/dashboard')}>
                    <ArrowLeft size={16} /> Back to Dashboard
                </button>
                <button className="btn btn-primary" onClick={handlePrint}>
                    <Printer size={16} /> Print Certificate
                </button>
            </div>

            <div className="certificate-container">
                {/* Background Template Image */}
                <img
                    src="/certificate-template.png"
                    alt="Certificate Template"
                    className="certificate-bg-image"
                />

                {/* Dynamic Content Overlay */}
                <div className="certificate-overlay">
                    {/* Recipient Name - positioned below "THIS CERTIFICATE IS PRESENTED TO" */}
                    <div className="certificate-recipient">
                        <h2 className="recipient-name">{recipientName}</h2>
                    </div>

                    {/* Certificate Number - positioned at bottom left */}
                    <div className="certificate-number">
                        Certificate # {certificateNumber}
                    </div>
                </div>
            </div>
        </div>
    );
};
