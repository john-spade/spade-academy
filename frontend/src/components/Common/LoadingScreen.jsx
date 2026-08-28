import React from 'react';
import '../../styles/loading.css';

export const LoadingScreen = ({ message = 'Loading…' }) => (
    <div className="loading-screen" role="status" aria-live="polite">
        <span className="loading-spinner" aria-hidden="true" />
        <p>{message}</p>
    </div>
);

export default LoadingScreen;
