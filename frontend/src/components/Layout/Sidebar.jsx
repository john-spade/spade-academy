import React from 'react';
import { NavLink } from 'react-router-dom';
import { LayoutDashboard, BookOpen, Users, Award, Settings, UserPlus, LogOut } from 'lucide-react';
import { useSidebar } from './MainLayout';
import { useAuth } from '../../context/AuthContext';

export const Sidebar = () => {
    const { sidebarCollapsed, setSidebarCollapsed } = useSidebar();
    const { user, logout } = useAuth();

    // Get user initials for avatar
    const getInitials = (name) => {
        if (!name) return 'U';
        return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
    };

    const handleSignOut = () => {
        logout();
    };

    return (
        <aside className={`sidebar ${sidebarCollapsed ? 'collapsed' : ''}`}>
            <div className="brand">
                {!sidebarCollapsed && <span className="brand-name">SPADE ACADEMY</span>}
            </div>



            <nav className="nav-links">
                <NavLink to="/" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                    <LayoutDashboard size={20} />
                    {!sidebarCollapsed && <span>Dashboard</span>}
                </NavLink>

                <NavLink to="/courses" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                    <BookOpen size={20} />
                    {!sidebarCollapsed && <span>Courses</span>}
                </NavLink>

                <NavLink to="/students" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                    <Users size={20} />
                    {!sidebarCollapsed && <span>Guards</span>}
                </NavLink>

                <NavLink to="/users" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                    <UserPlus size={20} />
                    {!sidebarCollapsed && <span>Users</span>}
                </NavLink>

                <NavLink to="/certificates" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                    <Award size={20} />
                    {!sidebarCollapsed && <span>Certificates</span>}
                </NavLink>

                <NavLink to="/settings" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                    <Settings size={20} />
                    {!sidebarCollapsed && <span>Settings</span>}
                </NavLink>
            </nav>

            <div className="sidebar-user">
                <div className="user-avatar">
                    <img
                        src={`https://ui-avatars.com/api/?name=${encodeURIComponent(user?.name || 'User')}&background=d0a868&color=091018`}
                        alt="User"
                    />
                </div>
                {!sidebarCollapsed && (
                    <div className="user-info">
                        <span className="user-name">{user?.name || 'User'}</span>
                        <span className="user-role">{user?.role === 'admin' ? 'Administrator' : 'Guard'}</span>
                    </div>
                )}
                <button className="signout-btn" onClick={handleSignOut} title="Sign Out">
                    <LogOut size={18} />
                </button>
            </div>
        </aside>
    );
};

