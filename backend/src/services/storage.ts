import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import {
  STORAGE_ACCESS_KEY_ID,
  STORAGE_BUCKET,
  STORAGE_ENDPOINT,
  STORAGE_REGION,
  STORAGE_SECRET_ACCESS_KEY,
} from '../config.js';

if (!STORAGE_ENDPOINT || !STORAGE_BUCKET || !STORAGE_ACCESS_KEY_ID || !STORAGE_SECRET_ACCESS_KEY) {
  throw new Error('Object storage configuration is incomplete. Set the STORAGE_* environment variables.');
}

const client = new S3Client({
  endpoint: STORAGE_ENDPOINT,
  region: STORAGE_REGION,
  forcePathStyle: true,
  credentials: {
    accessKeyId: STORAGE_ACCESS_KEY_ID,
    secretAccessKey: STORAGE_SECRET_ACCESS_KEY,
  },
});

export async function uploadObject(key: string, body: Buffer, contentType?: string) {
  await client.send(new PutObjectCommand({
    Bucket: STORAGE_BUCKET,
    Key: key,
    Body: body,
    ContentType: contentType,
  }));
}

export async function deleteObject(key: string) {
  await client.send(new DeleteObjectCommand({ Bucket: STORAGE_BUCKET, Key: key }));
}
