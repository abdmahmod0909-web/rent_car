import { DeleteObjectCommand, GetObjectCommand, ListObjectVersionsCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StorageService } from './storage.service';

/**
 * Backblaze B2 driver, through B2's S3-compatible API. The bucket must be private ("allPrivate"):
 * clients only get time-limited presigned URLs.
 */
@Injectable()
export class BackblazeStorageService extends StorageService {
  private readonly s3: S3Client;
  private readonly bucket: string;
  private readonly prefix: string;

  constructor(config: ConfigService) {
    super();
    const endpoint = config.getOrThrow<string>('B2_ENDPOINT').replace(/\/+$/, '');
    this.bucket = config.getOrThrow<string>('B2_BUCKET');
    this.prefix = (config.get<string>('B2_PREFIX') ?? '').replace(/^\/+|\/+$/g, '');
    this.s3 = new S3Client({
      endpoint,
      region: /^https:\/\/s3\.([^.]+)\.backblazeb2\.com$/.exec(endpoint)![1], // format enforced in env.ts
      credentials: {
        accessKeyId: config.getOrThrow<string>('B2_KEY_ID'),
        secretAccessKey: config.getOrThrow<string>('B2_APPLICATION_KEY'),
      },
      // B2 does not implement the CRC checksums newer AWS SDKs send by default.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
  }

  private ref(key: string) {
    return { Bucket: this.bucket, Key: this.prefix ? `${this.prefix}/${key}` : key };
  }

  async put(key: string, data: Buffer, contentType: string): Promise<void> {
    await this.s3.send(new PutObjectCommand({ ...this.ref(key), Body: data, ContentType: contentType }));
  }

  async get(key: string): Promise<Buffer> {
    const res = await this.s3.send(new GetObjectCommand(this.ref(key)));
    if (!res.Body) throw new Error(`Backblaze returned an empty body for ${key}`);
    return Buffer.from(await res.Body.transformToByteArray());
  }

  /**
   * B2 buckets are always versioned: a plain delete only hides the file and keeps its bytes. These files include ID
   * documents, so every version is removed explicitly.
   */
  async delete(key: string): Promise<void> {
    const { Bucket, Key } = this.ref(key);
    let KeyMarker: string | undefined;
    let VersionIdMarker: string | undefined;
    do {
      const page = await this.s3.send(new ListObjectVersionsCommand({ Bucket, Prefix: Key, KeyMarker, VersionIdMarker }));
      const versions = [...(page.Versions ?? []), ...(page.DeleteMarkers ?? [])].filter((v) => v.Key === Key);
      await Promise.all(versions.map((v) => this.s3.send(new DeleteObjectCommand({ Bucket, Key, VersionId: v.VersionId }))));
      KeyMarker = page.IsTruncated ? page.NextKeyMarker : undefined;
      VersionIdMarker = page.IsTruncated ? page.NextVersionIdMarker : undefined;
    } while (KeyMarker);
  }

  async signedUrl(key: string, ttlSeconds = 3600): Promise<string> {
    return getSignedUrl(this.s3, new GetObjectCommand(this.ref(key)), { expiresIn: ttlSeconds });
  }
}
