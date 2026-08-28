import React from 'react';
import '../../styles/guardDashboard.css'; // Reusing existing styles for now or create new ones

export const LoadingScreen = ({ message = "Loading..." }) => {
    return (
        <div className="guard-loading" style={{ position: 'fixed', inset: 0, zIndex: 9999 }}>
            <div className="loading-container">
                <div className="loading-spinner-large"></div>
                {/* Using a generic icon/logo if image path is tricky, but reusing existing logic */}
                <img src="/SPADE Academy Logo.jpeg" alt="Spade" className="loading-logo" onError={(e) => e.target.style.display = 'none'} />
            </div>
            <p>{message}</p>
        </div>
    );
};
