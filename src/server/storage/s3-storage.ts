import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  NotFound,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  READ_CACHE_CONTROL,
  READ_URL_TTL_SECONDS,
  readWindowStart,
  type SignReadInput,
  type SignUploadInput,
  type StorageAdapter,
  UPLOAD_URL_TTL_SECONDS,
} from './storage';

export type S3StorageConfig = {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  // Só os testes encurtam.
  timeouts?: { connectionTimeout: number; requestTimeout: number };
};

// Com as duas tentativas, o pior caso de uma chamada fica em uns 30 s.
const TIMEOUTS = { connectionTimeout: 5_000, requestTimeout: 15_000 };

export function createS3Storage(config: S3StorageConfig, now: () => Date = () => new Date()): StorageAdapter {
  const clientConfig: S3ClientConfig = {
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: true,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    // O SDK recente anexa um checksum CRC32 ao PUT por padrão; o navegador não o conhece e a assinatura não bateria.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    // Sem `throwOnRequestTimeout` o prazo só avisa e a chamada segue esperando.
    requestHandler: { ...TIMEOUTS, ...config.timeouts, throwOnRequestTimeout: true },
    maxAttempts: 2,
  };
  const client = new S3Client(clientConfig);
  const Bucket = config.bucket;

  return {
    async signRead({ key, contentType }: SignReadInput) {
      const signingDate = readWindowStart(now());
      const url = await getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket,
          Key: key,
          ResponseContentType: contentType,
          ResponseCacheControl: READ_CACHE_CONTROL,
        }),
        { expiresIn: READ_URL_TTL_SECONDS, signingDate },
      );
      return { url, expiresAt: new Date(signingDate.getTime() + READ_URL_TTL_SECONDS * 1000) };
    },
    async signUpload({ key, contentType, sizeBytes, expiresInSeconds = UPLOAD_URL_TTL_SECONDS }: SignUploadInput) {
      const url = await getSignedUrl(
        client,
        new PutObjectCommand({ Bucket, Key: key, ContentType: contentType, ContentLength: sizeBytes }),
        {
          expiresIn: expiresInSeconds,
          // Sem isto o presigner empurra os dois para a query e o storage deixa de os conferir.
          signableHeaders: new Set(['content-type', 'content-length']),
          unhoistableHeaders: new Set(['content-type', 'content-length']),
        },
      );
      return {
        url,
        headers: { 'Content-Type': contentType },
        expiresAt: new Date(now().getTime() + expiresInSeconds * 1000),
      };
    },
    async head(key) {
      try {
        const result = await client.send(new HeadObjectCommand({ Bucket, Key: key }));
        return { sizeBytes: result.ContentLength ?? 0, contentType: result.ContentType ?? '' };
      } catch (error) {
        if (error instanceof NotFound || (error as { name?: string }).name === 'NotFound') return null;
        throw error;
      }
    },
    async delete(key) {
      await client.send(new DeleteObjectCommand({ Bucket, Key: key }));
    },
    async put(key, body, contentType) {
      await client.send(new PutObjectCommand({ Bucket, Key: key, Body: body, ContentType: contentType }));
    },
  };
}
