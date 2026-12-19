import { DeleteObjectCommand, ListObjectVersionsCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { ConfigService } from '@nestjs/config';
import { validateEnv } from '../src/common/config/env';
import { BackblazeStorageService } from '../src/common/storage/backblaze-storage.service';

const b2 = {
  B2_ENDPOINT: 'https://s3.us-east-005.backblazeb2.com',
  B2_KEY_ID: 'test-key-id',
  B2_APPLICATION_KEY: 'test-app-key',
  B2_BUCKET: 'test-bucket',
  B2_PREFIX: 'rentgo',
};
const base = {
  DATABASE_URL: 'mysql://x', JWT_SECRET: 'x'.repeat(16), JWT_REFRESH_SECRET: 'y'.repeat(16),
  FIELD_ENCRYPTION_KEY: 'a'.repeat(64), STORAGE_DRIVER: 'backblaze',
};

describe('Backblaze storage driver (no network)', () => {
  const storage = new BackblazeStorageService(new ConfigService(b2));
  afterEach(() => jest.restoreAllMocks());

  it('signs expiring URLs for the bucket region without leaking the secret', async () => {
    const url = new URL(await storage.signedUrl('cars/1/a.jpg', 900));
    expect(url.host + url.pathname).toBe('test-bucket.s3.us-east-005.backblazeb2.com/rentgo/cars/1/a.jpg');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('900');
    expect(url.searchParams.get('X-Amz-Credential')).toContain('/us-east-005/s3/');
    expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
    expect(url.href).not.toContain(b2.B2_APPLICATION_KEY);
  });

  it('uploads with prefix and content type', async () => {
    const send = jest.spyOn(S3Client.prototype, 'send').mockImplementation(async () => ({}) as never);
    await storage.put('users/1/id.pdf', Buffer.from('x'), 'application/pdf');
    const cmd = send.mock.calls[0]![0] as PutObjectCommand;
    expect(cmd.input).toMatchObject({ Bucket: 'test-bucket', Key: 'rentgo/users/1/id.pdf', ContentType: 'application/pdf' });
  });

  it('deletes every version across pages, and only of the exact key', async () => {
    const deleted: unknown[] = [];
    jest.spyOn(S3Client.prototype, 'send').mockImplementation(async (cmd: unknown) => {
      if (cmd instanceof DeleteObjectCommand) { deleted.push([cmd.input.Key, cmd.input.VersionId]); return {} as never; }
      const second = (cmd as ListObjectVersionsCommand).input.KeyMarker === 'rentgo/a';
      return (second
        ? { Versions: [{ Key: 'rentgo/a', VersionId: 'v1' }, { Key: 'rentgo/a.bak', VersionId: 'other' }] }
        : { Versions: [{ Key: 'rentgo/a', VersionId: 'v2' }], DeleteMarkers: [{ Key: 'rentgo/a', VersionId: 'm1' }], IsTruncated: true, NextKeyMarker: 'rentgo/a', NextVersionIdMarker: 'v2' }) as never;
    });
    await storage.delete('a');
    expect(deleted).toEqual([['rentgo/a', 'v2'], ['rentgo/a', 'm1'], ['rentgo/a', 'v1']]);
  });

  it('refuses to start with missing or malformed B2 settings', () => {
    expect(validateEnv({ ...base, ...b2 }).STORAGE_DRIVER).toBe('backblaze');
    expect(() => validateEnv({ ...base, ...b2, B2_KEY_ID: '' })).toThrow(/B2_KEY_ID/);
    expect(() => validateEnv({ ...base, ...b2, B2_ENDPOINT: 'https://example.com' })).toThrow(/B2_ENDPOINT/);
  });
});
