import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import api from '../services/api';
import { readSession, writeSession, clearSession } from '../lib/api-client';

const AuthContext = createContext(null);

/** Member roles that may open the employer (corporate) side of the product. */
const EMPLOYER_ROLES = ['OWNER', 'ADMIN', 'MANAGER', 'KNOWLEDGEABLE_CONTACT'];
/** Member roles that may change rosters, plans, and assignments. */
const EMPLOYER_MANAGER_ROLES = ['OWNER', 'ADMIN', 'MANAGER'];

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [organization, setOrganization] = useState(null);
    const [loading, setLoading] = useState(true);

    /**
     * The marketing site hands a session over in the URL fragment, which is
     * never sent to a server or included in a referrer header.
     */
    const importHandoff = useCallback(() => {
        const hash = new URLSearchParams(window.location.hash.slice(1));
        const encoded = hash.get('verge-session');
        if (!encoded) return null;

        try {
            const payload = JSON.parse(decodeURIComponent(escape(atob(encoded))));
            if (!payload.accessToken || !payload.user) return null;
            writeSession({
                accessToken: payload.accessToken,
                refreshToken: payload.refreshToken ?? null,
                user: payload.user,
            });
            return payload.user;
        } catch (error) {
            console.error('Could not read the session handed over from the website', error);
            return null;
        } finally {
            window.history.replaceState(null, '', window.location.pathname + window.location.search);
        }
    }, []);

    const loadProfile = useCallback(async () => {
        try {
            const profile = await api.me();
            setUser(profile);
            setOrganization(profile.organization ?? null);

            const session = readSession();
            if (session) writeSession({ ...session, user: profile });
            return profile;
        } catch {
            clearSession();
            setUser(null);
            setOrganization(null);
            return null;
        }
    }, []);

    useEffect(() => {
        let cancelled = false;

        (async () => {
            importHandoff();
            const session = readSession();

            if (!session?.accessToken) {
                if (!cancelled) setLoading(false);
                return;
            }

            // Render immediately from the cached user, then confirm against the
            // server so a revoked account cannot keep working from cache.
            if (!cancelled && session.user) setUser(session.user);
            await loadProfile();
            if (!cancelled) setLoading(false);
        })();

        return () => { cancelled = true; };
    }, [importHandoff, loadProfile]);

    const login = useCallback((payload) => {
        writeSession({
            accessToken: payload.accessToken,
            refreshToken: payload.refreshToken ?? null,
            user: payload.user,
        });
        setUser(payload.user);
        setOrganization(payload.organization ?? null);
    }, []);

    const logout = useCallback(() => {
        clearSession();
        setUser(null);
        setOrganization(null);
    }, []);

    const value = useMemo(() => {
        const memberRole = user?.memberRole ?? null;

        return {
            user,
            organization,
            loading,
            login,
            logout,
            refreshProfile: loadProfile,

            /** Verge staff, not an employer administrator. */
            isPlatformAdmin: user?.role === 'ADMIN',
            /** Belongs to an employer and may open the corporate dashboard. */
            isEmployer: Boolean(user?.organizationId) && EMPLOYER_ROLES.includes(memberRole),
            /** May change rosters, assignments, and the written plan. */
            canManageWorkforce: Boolean(user?.organizationId) && EMPLOYER_MANAGER_ROLES.includes(memberRole),
            /** May answer employee questions about the employer's plan. */
            canAnswerQuestions: Boolean(user?.organizationId) && EMPLOYER_ROLES.includes(memberRole),
            /** Invited accounts must choose a password before anything else. */
            needsPasswordSetup: Boolean(user?.mustChangePassword),
            memberRole,
        };
    }, [user, organization, loading, login, logout, loadProfile]);

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (!context) throw new Error('useAuth must be used within an AuthProvider');
    return context;
};
