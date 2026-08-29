import apiClient from '../lib/api-client';

/**
 * Every path here is checked against backend/src/index.ts.
 *
 * The previous version was inherited from the Appwrite build and pointed at
 * routes that no longer existed (/users, /courses, /dashboard/stats, /lessons,
 * /todos, /signals), which is why the dashboard rendered but never loaded data.
 */
export const api = {
    // ─────────── auth ───────────
    login: (identifier, password) =>
        apiClient.post('/auth/login', { identifier, password }).then((r) => r.data),

    registerPersonal: (payload) =>
        apiClient.post('/auth/register/personal', payload).then((r) => r.data),

    registerCorporate: (payload) =>
        apiClient.post('/auth/register/corporate', payload).then((r) => r.data),

    me: () => apiClient.get('/auth/me').then((r) => r.data),

    inspectInvite: (token) => apiClient.get(`/auth/invites/${token}`).then((r) => r.data),
    acceptInvite: (token, password) =>
        apiClient.post('/auth/invites/accept', { token, password }).then((r) => r.data),

    forgotPassword: (email) => apiClient.post('/auth/password/forgot', { email }).then((r) => r.data),
    resetPassword: (token, password) =>
        apiClient.post('/auth/password/reset', { token, password }).then((r) => r.data),
    verifyEmail: (token) =>
        apiClient.post('/auth/email/verify', { token }).then((r) => r.data),
    resendEmailVerification: () =>
        apiClient.post('/auth/email/verify/resend').then((r) => r.data),
    changePassword: (currentPassword, newPassword) =>
        apiClient.post('/auth/password/change', { currentPassword, newPassword }).then((r) => r.data),

    // ─────────── dashboards ───────────
    /** The signed-in person's own training. */
    personalDashboard: () => apiClient.get('/admin/dashboard/me').then((r) => r.data),
    /** The employer's workforce view. */
    corporateDashboard: () => apiClient.get('/admin/dashboard/corporate').then((r) => r.data),
    /** Verge staff overview. */
    platformStats: () => apiClient.get('/admin/dashboard/stats').then((r) => r.data),
    /** Owner's review: the commercial picture. Verge staff only. */
    businessReview: () => apiClient.get('/admin/dashboard/business').then((r) => r.data),

    // ─────────── catalog and enrollment ───────────
    publishedCourses: () => apiClient.get('/enrollments/courses/published').then((r) => r.data.courses),
    myEnrollments: () => apiClient.get('/enrollments/me').then((r) => r.data.enrollments),
    enroll: (courseId) => apiClient.post('/enrollments', { courseId }).then((r) => r.data),

    getCourses: () => apiClient.get('/admin/courses').then((r) => r.data),
    createCourse: (data) => apiClient.post('/admin/courses', data).then((r) => r.data),
    updateCourse: (id, data) => apiClient.patch(`/admin/courses/${id}`, data).then((r) => r.data),
    deleteCourse: (id) => apiClient.delete(`/admin/courses/${id}`).then((r) => r.data),

    // ─────────── modules, lessons, quizzes ───────────
    getModules: (courseId) => apiClient.get(`/admin/courses/${courseId}/modules`).then((r) => r.data),
    createModule: (courseId, data) =>
        apiClient.post(`/admin/courses/${courseId}/modules`, data).then((r) => r.data),
    updateModule: (id, data) => apiClient.put(`/admin/modules/${id}`, data).then((r) => r.data),
    deleteModule: (id) => apiClient.delete(`/admin/modules/${id}`).then((r) => r.data),

    getLessons: (moduleId) => apiClient.get(`/admin/modules/${moduleId}/lessons`).then((r) => r.data),
    createLesson: (moduleId, data) =>
        apiClient.post(`/admin/modules/${moduleId}/lessons`, data).then((r) => r.data),
    updateLesson: (moduleId, lessonId, data) =>
        apiClient.put(`/admin/modules/${moduleId}/lessons/${lessonId}`, data).then((r) => r.data),
    completeLesson: (lessonId) =>
        apiClient.post(`/admin/modules/lessons/${lessonId}/complete`).then((r) => r.data),

    getModuleQuiz: (moduleId) => apiClient.get(`/admin/modules/${moduleId}/quiz`).then((r) => r.data),
    submitModuleQuiz: (moduleId, answers) =>
        apiClient.post(`/admin/modules/${moduleId}/quiz/submit`, { answers }).then((r) => r.data),
    updateModuleQuiz: (moduleId, questions) =>
        apiClient.put(`/admin/modules/${moduleId}/quiz`, { questions }).then((r) => r.data),

    myQuizAttempts: () => apiClient.get('/quizzes/attempts').then((r) => r.data),
    quizAttempt: (attemptId) => apiClient.get(`/quizzes/attempts/${attemptId}`).then((r) => r.data),

    // ─────────── progress ───────────
    myProgress: () => apiClient.get('/progress/my-progress').then((r) => r.data),
    reportWatchProgress: (moduleId, lastPosition) =>
        apiClient.post('/progress/video-watched', { moduleId, lastPosition }).then((r) => r.data),
    generateCertificate: (courseId) =>
        apiClient.post('/progress/generate-certificate', { courseId }).then((r) => r.data),

    // ─────────── certificates ───────────
    myCertificates: () => apiClient.get('/certificates/my').then((r) => r.data),
    orgCertificates: () => apiClient.get('/certificates/all').then((r) => r.data),
    verifyCertificate: (code) => apiClient.get(`/certificates/verify/${code}`).then((r) => r.data),

    // ─────────── compliance ───────────
    courseCompliance: (courseId) => apiClient.get(`/compliance/courses/${courseId}`).then((r) => r.data),
    askQuestion: (courseId, question) =>
        apiClient.post(`/compliance/courses/${courseId}/questions`, { question }).then((r) => r.data),
    answerQuestion: (questionId, response) =>
        apiClient.post(`/compliance/questions/${questionId}/answer`, { response }).then((r) => r.data),
    recordInteractionOffer: (courseId, moduleId) =>
        apiClient.post(`/compliance/courses/${courseId}/interaction-offer`, { moduleId }).then((r) => r.data),
    trainingRecords: () => apiClient.get('/compliance/records').then((r) => r.data),
    complianceHealth: () => apiClient.get('/compliance/health').then((r) => r.data),
    questionQueue: () => apiClient.get('/compliance/questions').then((r) => r.data),
    /** Returns the CSV as a Blob so the caller can offer it as a download. */
    exportRecords: () =>
        apiClient.get('/compliance/records/export', { responseType: 'blob' }).then((r) => r.data),

    // ─────────── written plan (WVPP) ───────────
    myPlanRequirement: (courseId) =>
        apiClient.get('/plans/mine/requirement', { params: courseId ? { courseId } : {} }).then((r) => r.data),
    acknowledgePlan: (payload) => apiClient.post('/plans/mine/acknowledge', payload).then((r) => r.data),
    planDocuments: () => apiClient.get('/plans/documents').then((r) => r.data),
    publishPlanVersion: (payload) => apiClient.post('/plans/documents/versions', payload).then((r) => r.data),
    acknowledgementReport: () => apiClient.get('/plans/acknowledgements').then((r) => r.data),
    saveCourseConfig: (courseId, payload) =>
        apiClient.put(`/plans/courses/${courseId}/config`, payload).then((r) => r.data),

    // ─────────── organization ───────────
    myOrganization: () => apiClient.get('/orgs/mine').then((r) => r.data),
    orgMembers: () => apiClient.get('/orgs/mine/members').then((r) => r.data.members),
    orgCompletions: () => apiClient.get('/orgs/mine/completions').then((r) => r.data.completions),
    updateOrganization: (payload) => apiClient.patch('/orgs/mine', payload).then((r) => r.data),
    inviteEmployee: (payload) => apiClient.post('/orgs/mine/invites', payload).then((r) => r.data),
    resendInvite: (userId) => apiClient.post(`/orgs/mine/invites/${userId}/resend`).then((r) => r.data),
    removeMember: (userId) => apiClient.delete(`/orgs/mine/members/${userId}`).then((r) => r.data),
    addKnowledgeableContact: (payload) =>
        apiClient.post('/orgs/mine/knowledgeable-contact', payload).then((r) => r.data),
    uploadRoster: (payload) => apiClient.post('/orgs/mine/roster', payload).then((r) => r.data),
    assignCourse: (payload) => apiClient.post('/orgs/mine/assignments', payload).then((r) => r.data),
    sendReminders: () => apiClient.post('/orgs/mine/reminders').then((r) => r.data),

    // ─────────── platform staff ───────────
    getUsers: (params = {}) => apiClient.get('/admin/users', { params }).then((r) => r.data),
    createUser: (data) => apiClient.post('/admin/users', data).then((r) => r.data),
    updateUser: (id, data) => apiClient.patch(`/admin/users/${id}`, data).then((r) => r.data),
    deleteUser: (id) => apiClient.delete(`/admin/users/${id}`).then((r) => r.data),

    // ─────────── notifications ───────────
    notifications: () => apiClient.get('/notifications').then((r) => r.data),
    markNotificationsRead: (ids) => apiClient.post('/notifications/mark-read', { ids }).then((r) => r.data),

    // ─────────── uploads ───────────
    /** kind is one of: video, image, plan. The server enforces role and type. */
    upload: (file, kind = 'image') => {
        const form = new FormData();
        form.append('file', file);
        return apiClient
            .post('/upload', form, {
                params: { kind },
                headers: { 'Content-Type': 'multipart/form-data' },
            })
            .then((r) => r.data);
    },
};

export default api;
