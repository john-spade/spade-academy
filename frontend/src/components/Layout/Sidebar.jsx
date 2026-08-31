import React from 'react';
import { NavLink } from 'react-router-dom';
import {
    LayoutDashboard, BookOpen, Award, LogOut,
    Globe, Users, FileText,
    MessageSquare, Building2, ShieldCheck, Archive, Library, LineChart, Inbox } from 'lucide-react';
import { useSidebar } from './MainLayout';
import { useAuth } from '../../context/AuthContext';
import { MARKETING_HOME } from '../../lib/marketing';

const NavItem = ({ to, icon: Icon, label, collapsed, end = false }) => (
    <NavLink to={to} end={end} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`} title={collapsed ? label : undefined}>
        <Icon size={20} aria-hidden="true" />
        {!collapsed && <span>{label}</span>}
    </NavLink>
);

/**
 * Navigation is grouped by what the person is doing, not by their job title:
 * "Your training" is the same for everyone, and the employer group appears
 * only for accounts that actually manage a workforce.
 */
export const Sidebar = () => {
    const { sidebarCollapsed } = useSidebar();
    const { user, organization, logout, isEmployer, canManageWorkforce, isPlatformAdmin, memberRole } = useAuth();
    const collapsed = sidebarCollapsed;

    const roleLabel = isPlatformAdmin
        ? 'Verge staff'
        : memberRole === 'OWNER' ? 'Owner'
            : memberRole === 'ADMIN' ? 'Administrator'
                : memberRole === 'MANAGER' ? 'Manager'
                    : memberRole === 'KNOWLEDGEABLE_CONTACT' ? 'Knowledgeable contact'
                        : 'Employee';

    return (
        <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
            <div className="brand">
                {!collapsed && <span className="brand-name">VERGE ACADEMY</span>}
            </div>

            <nav className="nav-links" aria-label="Main">
                {/* Verge staff operate the platform; they have no training of
                    their own, so they get the console instead of a learner nav. */}
                {isPlatformAdmin ? (
                    <>
                        {!collapsed && <p className="nav-group">Verge operations</p>}
                        <NavItem to="/" end icon={LayoutDashboard} label="Dashboard" collapsed={collapsed} />
                        <NavItem to="/courses" icon={BookOpen} label="Courses" collapsed={collapsed} />
                        <NavItem to="/inbox" icon={Inbox} label="Support inbox" collapsed={collapsed} />
                        <NavItem to="/users" icon={Users} label="Accounts" collapsed={collapsed} />
                        <NavItem to="/review" icon={LineChart} label="Owner review" collapsed={collapsed} />
                    </>
                ) : (
                    <>
                        {!collapsed && <p className="nav-group">Your training</p>}
                        <NavItem to="/" end icon={LayoutDashboard} label="My training" collapsed={collapsed} />
                        <NavItem to="/catalog" icon={Library} label="Course catalog" collapsed={collapsed} />
                        {organization && <NavItem to="/plan" icon={FileText} label="Workplace plan" collapsed={collapsed} />}
                    </>
                )}

                {isEmployer && (
                    <>
                        {!collapsed && <p className="nav-group">{organization?.name || 'Your organization'}</p>}
                        <NavItem to="/employer" end icon={Building2} label="Workforce" collapsed={collapsed} />
                        {canManageWorkforce && <NavItem to="/employer/roster" icon={Users} label="Roster" collapsed={collapsed} />}
                        <NavItem to="/employer/plan" icon={ShieldCheck} label="Written plan" collapsed={collapsed} />
                        <NavItem to="/employer/questions" icon={MessageSquare} label="Questions" collapsed={collapsed} />
                        {canManageWorkforce && <NavItem to="/employer/records" icon={Archive} label="Records" collapsed={collapsed} />}
                    </>
                )}

            </nav>

            <a
                className="sidebar-site-link"
                href={MARKETING_HOME}
                target="_blank"
                rel="noreferrer"
                title="Open vergeacademy.com"
            >
                <Globe size={17} aria-hidden="true" />
                {!collapsed && <span>Visit the website</span>}
            </a>

            <div className="sidebar-user">
                <div className="user-avatar" aria-hidden="true">
                    <span>{(user?.fullName ?? 'U').split(' ').map((part) => part[0]).join('').toUpperCase().slice(0, 2)}</span>
                </div>
                {!collapsed && (
                    <div className="user-info">
                        <span className="user-name">{user?.fullName || 'Signed in'}</span>
                        <span className="user-role">{roleLabel}</span>
                    </div>
                )}
                <button type="button" className="signout-btn" onClick={logout} aria-label="Sign out" title="Sign out">
                    <LogOut size={18} aria-hidden="true" />
                </button>
            </div>
        </aside>
    );
};

export default Sidebar;
