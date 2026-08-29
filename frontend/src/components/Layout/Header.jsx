import React from 'react';
import { Search, Bell, LogOut } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export const Header = () => {
    const { logout } = useAuth();

    return (
        <header className="top-header">
            <div className="search-bar">
                <Search size={18} aria-hidden="true" />
                <label htmlFor="global-search" className="sr-only">Search</label>
                <input id="global-search" type="search" placeholder="Search…" />
            </div>

            <div className="header-actions">
                <button type="button" className="action-btn" aria-label="Notifications">
                    <Bell size={20} aria-hidden="true" />
                    <span className="notification-badge" aria-hidden="true" />
                </button>
                <button type="button" className="logout-btn" onClick={logout}>
                    <LogOut size={17} aria-hidden="true" />
                    <span>Logout</span>
                </button>
            </div>
        </header>
    );
};

export default Header;
