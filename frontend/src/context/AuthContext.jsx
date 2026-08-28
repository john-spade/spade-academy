import React, { createContext, useContext, useState, useEffect } from 'react';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);

    // Cache key
    const CACHE_KEY = 'spade_user_cache';

    const importVergeSession = () => {
        const hash = new URLSearchParams(window.location.hash.slice(1));
        const encoded = hash.get('verge-session');
        if (!encoded) return null;

        try {
            const handoff = JSON.parse(decodeURIComponent(escape(atob(encoded))));
            if (!handoff.accessToken || !handoff.user) return null;

            const portalUser = {
                ...handoff.user,
                role: String(handoff.user.role || 'GUARD').toLowerCase(),
                token: handoff.accessToken,
                refreshToken: handoff.refreshToken || null,
            };
            localStorage.setItem(CACHE_KEY, JSON.stringify(portalUser));
            window.history.replaceState(null, '', window.location.pathname + window.location.search);
            return portalUser;
        } catch (error) {
            console.error('Could not import the Verge portal session', error);
            window.history.replaceState(null, '', window.location.pathname + window.location.search);
            return null;
        }
    };


    const checkUserStatus = async () => {
        try {
            const handedOffUser = importVergeSession();
            if (handedOffUser) {
                setUser(handedOffUser);
            } else {
                // Optimistic load from the dashboard application's own cache.
                const cached = localStorage.getItem(CACHE_KEY);
                if (cached) {
                const sessionUser = JSON.parse(cached);

                // Verify user still exists in DB (optional security check)
                // Since `api` is defined in services, we might need to import it or valid manually
                // We'll trust cache for speed, but could re-fetch.
                // Let's assume cache is valid for now to avoid circular dependency if api depends on auth? 
                // No, AuthContext depends on api usually. But api is imported in components.
                // We can import api here.

                setUser(sessionUser);
                }
            }
        } catch (error) {
            console.error("Auth check error", error);
            localStorage.removeItem(CACHE_KEY);
            setUser(null);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        checkUserStatus();
    }, []);

    const login = (userData) => {
        setUser(userData);
        localStorage.setItem(CACHE_KEY, JSON.stringify(userData));
    };

    const logout = async () => {
        // For custom auth, we just clear client state. 
        // If we were using Appwrite Sessions, we'd call account.deleteSession('current') here, 
        // but we can't because we never created a valid Appwrite session with the legacy password.
        setUser(null);
        localStorage.removeItem(CACHE_KEY);
    };

    const isAdmin = () => {
        return user?.role === 'admin';
    };

    const isGuard = () => {
        return user?.role === 'user' || user?.role === 'guard';
    };

    return (
        <AuthContext.Provider value={{ user, login, logout, loading, isAdmin, isGuard, checkUserStatus }}>
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
};
