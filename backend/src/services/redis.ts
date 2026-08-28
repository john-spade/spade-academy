import { createClient } from 'redis';
import { REDIS_URL } from '../config.js';

export const redis = REDIS_URL ? createClient({ url: REDIS_URL }) : null;

redis?.on('error', (error) => {
  console.error('Redis connection error:', error.message);
});

export async function connectRedis() {
  if (redis && !redis.isOpen) {
    await redis.connect();
  }
}
