import React, { createContext, useContext, useState, useCallback } from 'react';
import { NotificationModal } from '../components/Common/NotificationModal';

const NotificationContext = createContext(null);

export const NotificationProvider = ({ children }) => {
    const [notification, setNotification] = useState({
        isOpen: false,
        type: 'info', // 'success', 'error', 'warning', 'info'
        title: '',
        message: '',
    });

    const showNotification = useCallback((type, message, title = null) => {
        const titles = {
            success: 'Success',
            error: 'Error',
            warning: 'Warning',
            info: 'Information'
        };

        setNotification({
            isOpen: true,
            type,
            title: title || titles[type] || 'Notification',
            message,
        });
    }, []);

    const hideNotification = useCallback(() => {
        setNotification(prev => ({ ...prev, isOpen: false }));
    }, []);

    // Convenience methods
    const success = useCallback((message, title) => showNotification('success', message, title), [showNotification]);
    const error = useCallback((message, title) => showNotification('error', message, title), [showNotification]);
    const warning = useCallback((message, title) => showNotification('warning', message, title), [showNotification]);
    const info = useCallback((message, title) => showNotification('info', message, title), [showNotification]);

    return (
        <NotificationContext.Provider value={{ showNotification, hideNotification, success, error, warning, info }}>
            {children}
            <NotificationModal
                isOpen={notification.isOpen}
                onClose={hideNotification}
                type={notification.type}
                title={notification.title}
                message={notification.message}
            />
        </NotificationContext.Provider>
    );
};

export const useNotification = () => {
    const context = useContext(NotificationContext);
    if (!context) {
        throw new Error('useNotification must be used within a NotificationProvider');
    }
    return context;
};
