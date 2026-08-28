import { STORAGE_BUCKET, STORAGE_ENDPOINT, STORAGE_PUBLIC_URL } from '../config.js';
import { deleteObject } from '../services/storage.js';

export const deleteFileFromUrl = async (fileUrl: string | null) => {
    if (!fileUrl) return;

    try {
        const baseUrl = STORAGE_PUBLIC_URL || `${STORAGE_ENDPOINT}/${STORAGE_BUCKET}`;
        const key = fileUrl.startsWith(baseUrl)
            ? fileUrl.slice(baseUrl.length + 1)
            : new URL(fileUrl).pathname.replace(/^\//, '');

        if (!key) return;
        await deleteObject(key);
        console.log(`Successfully deleted object: ${key}`);
    } catch (error) {
        console.error(`Error deleting file from URL/path ${fileUrl}:`, error);
    }
};
