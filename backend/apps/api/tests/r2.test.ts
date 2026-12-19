/**
 * R2 configuration matrix + local media-store regression tests.
 * Run: node -r ../../node_modules/ts-node/register/transpile-only tests/r2.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

const R2_KEYS = [
  'R2_ACCOUNT_ID',
  'R2_ENDPOINT',
  'R2_BUCKET',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
];

// media.ts reads MEDIA_UPLOAD_DIR at import time — point it at a temp dir first.
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bytecraft-media-'));
process.env.MEDIA_UPLOAD_DIR = tmpDir;

/* eslint-disable @typescript-eslint/no-var-requires */
const r2 = require('../src/lib/r2');
const media = require('../src/lib/media');
/* eslint-enable @typescript-eslint/no-var-requires */

function clearR2Env() {
  for (const key of R2_KEYS) delete process.env[key];
  r2.resetR2ForTests();
}

test('r2 config: all unset → disabled', () => {
  clearR2Env();
  assert.equal(r2.r2Config(), null);
  assert.equal(r2.r2Enabled(), false);
});

test('r2 config: partial set → loud error naming the missing keys', () => {
  clearR2Env();
  process.env.R2_ACCOUNT_ID = 'acct123';
  process.env.R2_ENDPOINT = 'https://acct123.r2.cloudflarestorage.com';
  r2.resetR2ForTests();
  assert.throws(
    () => r2.r2Config(),
    (error: Error) =>
      error.message.includes('R2 is partially configured') &&
      error.message.includes('R2_BUCKET') &&
      error.message.includes('R2_ACCESS_KEY_ID') &&
      error.message.includes('R2_SECRET_ACCESS_KEY') &&
      !error.message.includes('R2_ACCOUNT_ID,') &&
      !error.message.includes('R2_ENDPOINT,'),
  );
});

test('r2 config: all five set → enabled, endpoint trimmed', () => {
  clearR2Env();
  process.env.R2_ACCOUNT_ID = 'acct123';
  process.env.R2_ENDPOINT = 'https://acct123.r2.cloudflarestorage.com/';
  process.env.R2_BUCKET = 'byte-craft';
  process.env.R2_ACCESS_KEY_ID = 'keyid';
  process.env.R2_SECRET_ACCESS_KEY = 'secret';
  r2.resetR2ForTests();
  const config = r2.r2Config();
  assert.ok(config);
  assert.equal(config.bucket, 'byte-craft');
  assert.equal(config.endpoint, 'https://acct123.r2.cloudflarestorage.com');
  assert.equal(r2.r2Enabled(), true);
  clearR2Env();
});

test('r2 IO without config → explicit error', async () => {
  clearR2Env();
  await assert.rejects(() => r2.r2Put('k', Buffer.from('x'), 'image/png'), /not configured/);
  await assert.rejects(() => r2.r2Get('k'), /not configured/);
  await assert.rejects(() => r2.r2Delete('k'), /not configured/);
});

test('local media store: persist → resolve → read → delete', async () => {
  clearR2Env();
  const rows = new Map<string, Record<string, unknown>>();
  const fakeDb = {
    mediaAsset: {
      findUnique: async ({ where }: { where: { id?: string; sha256?: string } }) => {
        if (where.sha256) {
          for (const row of rows.values()) if (row.sha256 === where.sha256) return row;
          return null;
        }
        return rows.get(where.id!) ?? null;
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        for (const row of rows.values()) {
          if (row.sha256 === data.sha256) {
            const error = new Error('duplicate') as Error & { code: string };
            error.code = 'P2002';
            throw error;
          }
        }
        const row = { id: `m${rows.size + 1}`, width: null, height: null, createdAt: new Date(), ...data };
        rows.set(row.id, row);
        return row;
      },
      delete: async ({ where }: { where: { id: string } }) => rows.delete(where.id),
    },
  };

  const buffer = Buffer.from('fake-png-bytes');
  const asset = await media.persistImage(fakeDb, buffer, 'image/png', { altText: 'fig' });
  assert.equal(asset.objectKey, `${asset.sha256}.png`);
  assert.ok(fs.existsSync(path.join(tmpDir, asset.objectKey)), 'file written to MEDIA_UPLOAD_DIR');

  // Same bytes again → dedupes to the existing row, no second file.
  const again = await media.persistImage(fakeDb, buffer, 'image/png');
  assert.equal(again.id, asset.id);

  const found = await media.resolveMediaFile(fakeDb, asset.id);
  assert.ok(found);
  assert.equal(found.filePath, path.join(tmpDir, asset.objectKey));
  const bytes = await media.readMediaBytes(found);
  assert.ok(bytes && bytes.equals(buffer));

  await media.deleteMediaFile(asset.objectKey);
  assert.ok(!fs.existsSync(path.join(tmpDir, asset.objectKey)));
});

test('r2 mode: resolve returns the row without a local file', async () => {
  clearR2Env();
  for (const [key, value] of [
    ['R2_ACCOUNT_ID', 'acct123'],
    ['R2_ENDPOINT', 'https://acct123.r2.cloudflarestorage.com'],
    ['R2_BUCKET', 'byte-craft'],
    ['R2_ACCESS_KEY_ID', 'keyid'],
    ['R2_SECRET_ACCESS_KEY', 'secret'],
  ] as const) {
    process.env[key] = value;
  }
  r2.resetR2ForTests();

  const row = {
    id: 'r2-row',
    objectKey: 'deadbeef.png',
    mime: 'image/png',
    bytes: 4,
    sha256: 'deadbeef',
    width: null,
    height: null,
    altText: 'x',
    scanStatus: 'CLEAN',
    createdAt: new Date(),
  };
  const fakeDb = {
    mediaAsset: {
      findUnique: async () => row,
    },
  };

  const found = await media.resolveMediaFile(fakeDb, 'r2-row');
  assert.ok(found);
  assert.equal(found.asset.id, 'r2-row');
  assert.equal(found.filePath, null, 'no local copy — bytes live in R2');
  clearR2Env();
});
