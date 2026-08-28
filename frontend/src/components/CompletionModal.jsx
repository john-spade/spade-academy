import React from 'react';
import { Award, ArrowRight } from 'lucide-react';
import '../styles/modal.css';

const CompletionModal = ({ isOpen, onClose, onCertificate, courseTitle }) => {
    if (!isOpen) return null;

    return (
        <div className="modal-overlay">
            <div className="modal-content completion-modal">
                <div className="modal-header-icon">
                    <Award size={48} color="#d97706" />
                </div>
                <h2>Congratulations!</h2>
                <p>You have successfully completed all lessons in:</p>
                <h3 className="course-title-modal">{courseTitle}</h3>

                <div className="modal-actions">
                    <button className="btn btn-secondary" onClick={onClose}>
                        Close
                    </button>
                    <button className="btn btn-primary" onClick={onCertificate}>
                        View Certificate <ArrowRight size={16} />
                    </button>
                </div>
            </div>
        </div>
    );
};

export default CompletionModal;
