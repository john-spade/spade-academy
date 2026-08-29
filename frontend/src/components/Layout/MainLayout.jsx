import React, { useState, createContext, useContext } from 'react';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { Outlet } from 'react-router-dom';
import { EmailVerificationBanner } from '../EmailVerificationBanner';
import '../../styles/layout.css';

// Context for sidebar state
export const SidebarContext = createContext();
export const useSidebar = () => useContext(SidebarContext);

export const MainLayout = () => {
    const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

    return (
        <SidebarContext.Provider value={{ sidebarCollapsed, setSidebarCollapsed }}>
            <div className="app-container">
                <Sidebar />
                <div className={`main-content ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
                    <Header />
                    <main className="page-content">
                        <EmailVerificationBanner />
                        <Outlet />
                    </main>
                </div>
            </div>
        </SidebarContext.Provider>
    );
};
