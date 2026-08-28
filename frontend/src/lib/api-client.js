import axios from 'axios';

export const SESSION_KEY = 'verge_session';

export const readSession = () => {
    try {
        return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    } catch {
        return null;
    }
};

export const writeSession = (session) => {
    try {
        localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } catch {
        // Storage unavailable (private browsing). The session still works for
        // this tab; it just will not survive a reload.
    }
};

export const clearSession = () => {
    try {
        localStorage.removeItem(SESSION_KEY);
    } catch {
        // Nothing to do — the in-memory session is cleared by the caller.
    }
};

const apiClient = axios.create({
    baseURL: `${import.meta.env.VITE_API_URL}/api`,
    headers: { 'Content-Type': 'application/json' },
});

apiClient.interceptors.request.use((config) => {
    const session = readSession();
    if (session?.accessToken) {
        config.headers.Authorization = `Bearer ${session.accessToken}`;
    }
    return config;
});

// Endpoints that must not trigger a refresh-and-retry cycle: a 401 from these
// means the credentials were wrong, not that the session went stale.
const NO_RETRY = ['/auth/login', '/auth/refresh', '/auth/register', '/auth/password'];

let refreshInFlight = null;

/**
 * Exchanges the refresh token once, even if several requests fail at the same
 * moment — they all await the same promise rather than each starting their own
 * refresh and racing to overwrite the session.
 */
const refreshSession = async () => {
    const session = readSession();
    if (!session?.refreshToken) throw new Error('No refresh token');

    refreshInFlight = refreshInFlight ?? (async () => {
        try {
            const { data } = await axios.post(
                `${import.meta.env.VITE_API_URL}/api/auth/refresh`,
                { refreshToken: session.refreshToken },
                { headers: { 'Content-Type': 'application/json' } },
            );
            const next = {
                accessToken: data.accessToken,
                refreshToken: data.refreshToken,
                user: data.user,
            };
            writeSession(next);
            return next;
        } finally {
            refreshInFlight = null;
        }
    })();

    return refreshInFlight;
};

apiClient.interceptors.response.use(
    (response) => response,
    async (error) => {
        const original = error.config;
        const status = error.response?.status;
        const url = original?.url ?? '';

        if (status === 401 && !original?._retried && !NO_RETRY.some((path) => url.startsWith(path))) {
            original._retried = true;
            try {
                const session = await refreshSession();
                original.headers.Authorization = `Bearer ${session.accessToken}`;
                return apiClient(original);
            } catch {
                clearSession();
                if (!window.location.pathname.startsWith('/login')) {
                    window.location.assign('/login?expired=1');
                }
            }
        }

        return Promise.reject(error);
    },
);

/** The message the API actually sent, so the UI never shows a bare status code. */
export const errorMessage = (error, fallback = 'Something went wrong. Try again.') => {
    const data = error?.response?.data;
    if (data?.issues?.length) return data.issues.map((issue) => issue.message).join(' ');
    return data?.message || fallback;
};

export default apiClient;
