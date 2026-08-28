import React from 'react';
import { Search, Bell } from 'lucide-react';

export const Header = () => {
    return (
        <header className="top-header">
            <div className="search-bar">
                <Search size={18} className="text-gray-400" />
                <input type="text" placeholder="Search..." />
            </div>

            <div className="header-actions">
                <button className="action-btn">
                    <Bell size={20} />
                    <span className="notification-badge"></span>
                </button>
            </div>
        </header>
    );
};
