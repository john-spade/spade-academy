import React from 'react';
import { X, CheckCircle, AlertTriangle, AlertCircle, Info } from 'lucide-react';
import '../../styles/notificationModal.css';

export const NotificationModal = ({ isOpen, onClose, type, title, message }) => {
    if (!isOpen) return null;

    const icons = {
        success: <CheckCircle size={48} />,
        error: <AlertCircle size={48} />,
        warning: <AlertTriangle size={48} />,
        info: <Info size={48} />
    };

    return (
        <div className="notification-modal-overlay" onClick={onClose}>
            <div className={`notification-modal notification-${type}`} onClick={e => e.stopPropagation()}>
                <button className="notification-close" onClick={onClose}>
                    <X size={20} />
                </button>
                <div className="notification-icon">
                    {icons[type] || icons.info}
                </div>
                <h3 className="notification-title">{title}</h3>
                <p className="notification-message">{message}</p>
                <button className="notification-button" onClick={onClose}>
                    OK
                </button>
            </div>
        </div>
    );
};
