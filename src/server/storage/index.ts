import { env } from '../env';
import { createS3Storage } from './s3-storage';
import type { StorageAdapter } from './storage';

export const storage: StorageAdapter = createS3Storage({
  endpoint: env.S3_ENDPOINT,
  region: env.S3_REGION,
  bucket: env.S3_BUCKET,
  accessKeyId: env.S3_ACCESS_KEY_ID,
  secretAccessKey: env.S3_SECRET_ACCESS_KEY,
});
