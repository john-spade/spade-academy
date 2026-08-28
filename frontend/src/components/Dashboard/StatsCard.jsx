import React from 'react';

export const StatsCard = ({ title, value, trend, trendIsPositive, icon: Icon }) => {
    return (
        <div className="stats-card">
            <div className="stats-header">
                <span className="stats-title">{title}</span>
                {Icon && <Icon size={18} className="stats-icon" />}
            </div>
            <h3 className="stats-value">{value}</h3>
            <div className={`stats-trend ${trendIsPositive ? 'positive' : 'negative'}`}>
                <span>{trend}</span>
                <span>from last month</span>
            </div>
        </div>
    );
};
