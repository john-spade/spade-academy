import axios from 'axios';

const apiClient = axios.create({
    baseURL: `${import.meta.env.VITE_API_URL}/api`,
    headers: {
        'Content-Type': 'application/json',
    },
});

// Add interceptor to include token
apiClient.interceptors.request.use((config) => {
    const cached = localStorage.getItem('spade_user_cache');
    if (cached) {
        const { token } = JSON.parse(cached);
        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }
    }
    return config;
});

export default apiClient;