import path from 'path';
import dotenv from 'dotenv';
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.string().default('development'),
  PORT: z.coerce.number().default(3001),
  WEB_ORIGIN: z.string().default('http://localhost:3000'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  // Shared with the worker so images extracted from documents and images
  // uploaded through the API land in the same directory in development.
  MEDIA_UPLOAD_DIR: z.string().optional(),
});

// Process refuses to start if anything is missing or invalid.
export const env = schema.parse(process.env);

// Values that were once committed to this repository must never be used again.
const LEAKED_SECRETS = new Set([
  '5f2b8a7c9d0e1f3a4b6c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a',
  '9f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1',
]);
if (LEAKED_SECRETS.has(env.JWT_SECRET)) {
  throw new Error(
    'JWT_SECRET is a value that was previously committed to the repository. ' +
      'Rotate it with a fresh 48-byte hex value (crypto.randomBytes(48).toString("hex")).',
  );
}