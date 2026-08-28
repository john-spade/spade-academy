import apiClient from '../lib/api-client';

export const api = {
    // =========== AUTH ===========
    login: async (email, password) => {
        try {
            const response = await apiClient.post('/auth/login', { identifier: email, password });
            const { user, accessToken, refreshToken } = response.data;

            return {
                ...user,
                role: String(user.role || 'GUARD').toLowerCase(),
                $id: user.id, // Compatibility adapter
                auth_id: 'custom_' + user.id,
                token: accessToken,
                refreshToken: refreshToken || null
            };
        } catch (error) {
            console.error("Login failed", error);
            throw error;
        }
    },

    getAuthUser: async (id) => {
        try {
            const response = await apiClient.get('/auth/me');
            return response.data;
        } catch (e) {
            return null;
        }
    },

    // =========== USERS ===========
    getUsers: async (params = {}) => {
        const response = await apiClient.get('/users', { params });
        return response.data;
    },

    createUser: async (data) => {
        const response = await apiClient.post('/users', data);
        return response.data;
    },

    updateUser: async (id, data) => {
        const response = await apiClient.put(`/users/${id}`, data);
        return response.data;
    },

    deleteUser: async (id) => {
        const response = await apiClient.delete(`/users/${id}`);
        return response.data;
    },

    // =========== DASHBOARD & PROGRESS ===========
    getGuardDashboard: async (userId) => {
        try {
            const response = await apiClient.get('/dashboard/guard');
            return response.data;
        } catch (error) {
            console.error("Error fetching dashboard:", error);
            throw error;
        }
    },

    getDashboardStats: async () => {
        try {
            const response = await apiClient.get('/dashboard/stats');
            return response.data;
        } catch (error) {
            console.error("Error fetching dashboard stats:", error);
            return {
                active_guards: 0,
                total_courses: 0,
                total_certificates: 0,
                completion_rate: 0
            };
        }
    },

    getUserProgress: async (userId) => {
        try {
            const response = await apiClient.get('/progress');
            return new Set(response.data.filter(p => p.completed).map(p => p.lessonId));
        } catch (error) {
            return new Set();
        }
    },

    markLessonStarted: async (userId, lessonId) => {
        try {
            await apiClient.post('/progress', { lessonId, completed: false });
            return true;
        } catch (error) {
            return false;
        }
    },

    markLessonComplete: async (userId, lessonId) => {
        try {
            await apiClient.post('/progress', { lessonId, completed: true });
            return true;
        } catch (error) {
            return false;
        }
    },

    // =========== COURSES ===========
    getCourse: async (id) => {
        const response = await apiClient.get(`/courses/${id}`);
        return response.data;
    },

    getCourses: async (params = {}) => {
        const response = await apiClient.get('/courses');
        return response.data;
    },

    createCourse: async (data) => {
        const response = await apiClient.post('/courses', data);
        return response.data;
    },

    updateCourse: async (id, data) => {
        const response = await apiClient.put(`/courses/${id}`, data);
        return response.data;
    },

    deleteCourse: async (id) => {
        const response = await apiClient.delete(`/courses/${id}`);
        return response.data;
    },

    // =========== MODULES & LESSONS ===========
    createModule: async (courseId, data) => {
        const response = await apiClient.post('/modules', { ...data, courseId });
        return response.data;
    },

    updateModule: async (id, data) => {
        const response = await apiClient.put(`/modules/${id}`, data);
        return response.data;
    },

    deleteModule: async (id) => {
        const response = await apiClient.delete(`/modules/${id}`);
        return response.data;
    },

    getLesson: async (id) => {
        const response = await apiClient.get(`/lessons/${id}`);
        return response.data;
    },

    createLesson: async (moduleId, data) => {
        const response = await apiClient.post('/lessons', { ...data, moduleId });
        return response.data;
    },

    updateLesson: async (id, data) => {
        const response = await apiClient.put(`/lessons/${id}`, data);
        return response.data;
    },

    deleteLesson: async (id) => {
        const response = await apiClient.delete(`/lessons/${id}`);
        return response.data;
    },

    // =========== QUIZZES ===========
    getLessonQuizzes: async (lessonId) => {
        const response = await apiClient.get(`/lessons/${lessonId}/quizzes`);
        return response.data;
    },

    createQuiz: async (lessonId, data) => {
        const response = await apiClient.post('/quizzes', { ...data, lessonId });
        return response.data;
    },

    updateQuiz: async (id, data) => {
        const response = await apiClient.put(`/quizzes/${id}`, data);
        return response.data;
    },

    submitLessonQuiz: async (lessonId, answers) => {
        const response = await apiClient.post('/quizzes/submit', { lessonId, answers });
        const { passed, score } = response.data;
        return {
            passed,
            score,
            message: passed ? 'Correct! Good job.' : `Incorrect. You got ${score}%`
        };
    },

    // =========== GUARDS & UTILS ===========
    getGuardProfile: async (userId) => {
        const response = await apiClient.get(`/guards/${userId}/profile`);
        return response.data;
    },

    updateGuardProfile: async (userId, data) => {
        const response = await apiClient.post(`/guards/${userId}/profile`, data);
        return response.data;
    },

    getTodos: async () => {
        const response = await apiClient.get('/todos');
        return response.data;
    },

    createTodo: async (task) => {
        const response = await apiClient.post('/todos', { task });
        return response.data;
    },

    getSignals: async () => {
        const response = await apiClient.get('/signals');
        return response.data;
    },

    uploadImage: async (file) => {
        const formData = new FormData();
        formData.append('file', file);
        // Placeholder implementation - backend currently doesn't have an upload endpoint
        // return await apiClient.post('/upload', formData);
        return { url: 'https://via.placeholder.com/150' };
    }
};

export default api;
