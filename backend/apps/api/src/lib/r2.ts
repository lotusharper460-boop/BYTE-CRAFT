import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

/**
 * Cloudflare R2 (S3-compatible) storage for question media.
 *
 * All five variables must be set together or none of them: a partial
 * configuration is a typo and must fail loudly at first use instead of
 * silently falling back to local disk in production.
 */
export type R2Config = {
  accountId: string;
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
};

const R2_KEYS = [
  'R2_ACCOUNT_ID',
  'R2_ENDPOINT',
  'R2_BUCKET',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
] as const;

let cached: R2Config | null | undefined;

export function r2Config(): R2Config | null {
  if (cached !== undefined) return cached;

  const values = R2_KEYS.map((key) => process.env[key]?.trim() || '');
  const present = values.filter(Boolean).length;

  if (present === 0) {
    cached = null;
    return cached;
  }
  if (present !== R2_KEYS.length) {
    const missing = R2_KEYS.filter((_, i) => !values[i]);
    throw new Error(
      `R2 is partially configured — missing: ${missing.join(', ')}. ` +
        'Set all five R2_* variables or remove them all.',
    );
  }

  const [accountId, endpoint, bucket, accessKeyId, secretAccessKey] = values;
  cached = {
    accountId,
    endpoint: endpoint.replace(/\/+$/, ''),
    bucket,
    accessKeyId,
    secretAccessKey,
  };
  return cached;
}

export const r2Enabled = (): boolean => r2Config() !== null;

let client: S3Client | null = null;

function r2Client(config: R2Config): S3Client {
  if (!client) {
    client = new S3Client({
      // R2 signs with region "auto" regardless of the bucket jurisdiction.
      region: 'auto',
      endpoint: config.endpoint,
      forcePathStyle: true,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
  }
  return client;
}

/** Uploads one object (server-side only; the buffer never leaves the backend). */
export async function r2Put(key: string, body: Buffer, mime: string): Promise<void> {
  const config = r2Config();
  if (!config) throw new Error('R2 is not configured.');
  await r2Client(config).send(
    new PutObjectCommand({
      Bucket: config.bucket,
      Key: key,
      Body: body,
      ContentType: mime,
      CacheControl: 'public, max-age=31536000, immutable',
    }),
  );
}

/**
 * Downloads one object. Returns null when the key does not exist so callers
 * can fall back to files that predate the R2 migration.
 */
export async function r2Get(key: string): Promise<Buffer | null> {
  const config = r2Config();
  if (!config) throw new Error('R2 is not configured.');
  try {
    const out = await r2Client(config).send(
      new GetObjectCommand({ Bucket: config.bucket, Key: key }),
    );
    const bytes = await out.Body?.transformToByteArray();
    return bytes ? Buffer.from(bytes) : null;
  } catch (error) {
    const name = (error as { name?: string }).name;
    if (name === 'NoSuchKey' || name === 'NotFound') return null;
    throw error;
  }
}

export async function r2Delete(key: string): Promise<void> {
  const config = r2Config();
  if (!config) throw new Error('R2 is not configured.');
  try {
    await r2Client(config).send(
      new DeleteObjectCommand({ Bucket: config.bucket, Key: key }),
    );
  } catch (error) {
    const name = (error as { name?: string }).name;
    if (name === 'NoSuchKey' || name === 'NotFound') return;
    throw error;
  }
}

/** Test hook: clears the memoised config/client between test cases. */
export function resetR2ForTests(): void {
  cached = undefined;
  client = null;
}
