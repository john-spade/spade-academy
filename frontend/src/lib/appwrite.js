import { Client, Account, Databases, Storage } from 'appwrite';

const client = new Client();

// Replace with your Appwrite details
const ENDPOINT = import.meta.env.VITE_APPWRITE_ENDPOINT;
const PROJECT_ID = import.meta.env.VITE_APPWRITE_PROJECT_ID;

client
    .setEndpoint(ENDPOINT)
    .setProject(PROJECT_ID);

export const account = new Account(client);
export const databases = new Databases(client);
export const storage = new Storage(client);

// Configuration for Database and Collections
// You will need to create these in your Appwrite console and update the IDs here
export const APPWRITE_CONFIG = {
    PROJECT_NAME: import.meta.env.VITE_APPWRITE_PROJECT_NAME,
    DATABASE_ID: '696797ae00243340d8d8', // Replace with your Database ID
    COLLECTIONS: {
        USERS: 'users',
        COURSES: 'courses', // Legacy, might not be used in optimized mode but safe to keep
        MODULES: 'modules',
        LESSONS: 'lessons',
        QUIZZES: 'quizzes',
        QUIZ_RESULTS: 'quiz_results',
        QUIZ_SCORES: 'quiz_scores',
        USER_PROGRESS: 'progress', // Mapped to new 'progress' collection
        ROLES: 'roles', // New
        CERTIFICATES: 'certificates',
        TODOS: 'todos',
        CALLIE_SIGNALS: 'callie_signals'
    }
};

export default client;
