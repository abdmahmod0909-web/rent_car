import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary, UploadApiResponse } from 'cloudinary';
import { StorageService } from './storage.service';

/**
 * Cloudinary driver (free tier works). Every file is uploaded as a `raw` asset with
 * delivery type `authenticated`, so nothing is publicly reachable: bytes are stored as-is
 * (images, PDFs, signatures) and clients only get time-limited signed download URLs.
 */
@Injectable()
export class CloudinaryStorageService extends StorageService {
  private static readonly opts = { resource_type: 'raw', type: 'authenticated' } as const;
  private readonly folder: string;

  constructor(config: ConfigService) {
    super();
    cloudinary.config({
      cloud_name: config.getOrThrow<string>('CLOUDINARY_CLOUD_NAME'),
      api_key: config.getOrThrow<string>('CLOUDINARY_API_KEY'),
      api_secret: config.getOrThrow<string>('CLOUDINARY_API_SECRET'),
      secure: true,
    });
    this.folder = (config.get<string>('CLOUDINARY_FOLDER') ?? '').replace(/^\/+|\/+$/g, '');
  }

  private id(key: string) {
    return this.folder ? `${this.folder}/${key}` : key;
  }

  put(key: string, data: Buffer, _contentType: string): Promise<void> {
    return new Promise((resolve, reject) => {
      cloudinary.uploader
        .upload_stream(
          { ...CloudinaryStorageService.opts, public_id: this.id(key), overwrite: true, invalidate: true },
          (err?: unknown, res?: UploadApiResponse) => (err || !res ? reject(err ?? new Error('Cloudinary upload failed')) : resolve()),
        )
        .end(data);
    });
  }

  async get(key: string): Promise<Buffer> {
    const res = await fetch(await this.signedUrl(key, 60));
    if (!res.ok) throw new Error(`Cloudinary download failed (${res.status}) for ${key}`);
    return Buffer.from(await res.arrayBuffer());
  }

  async delete(key: string) {
    await cloudinary.uploader.destroy(this.id(key), { ...CloudinaryStorageService.opts, invalidate: true });
  }

  async signedUrl(key: string, ttlSeconds = 3600) {
    return cloudinary.utils.private_download_url(this.id(key), '', {
      ...CloudinaryStorageService.opts,
      expires_at: Math.floor(Date.now() / 1000) + ttlSeconds,
    });
  }
}
