import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';
import { StorageService } from './storage.service';

/** Dev driver: files on disk, served through FilesController with HMAC-signed, expiring URLs. */
@Injectable()
export class LocalStorageService extends StorageService {
  private readonly root: string;
  private readonly baseUrl: string;
  private readonly secret: string;

  constructor(config: ConfigService) {
    super();
    this.root = path.resolve(config.getOrThrow<string>('STORAGE_LOCAL_DIR'));
    this.baseUrl = config.getOrThrow<string>('API_PUBLIC_URL').replace(/\/$/, '');
    this.secret = config.getOrThrow<string>('JWT_SECRET');
  }

  private resolve(key: string): string {
    const full = path.resolve(this.root, key);
    if (!full.startsWith(this.root + path.sep)) throw new Error('Invalid storage key');
    return full;
  }

  async put(key: string, data: Buffer): Promise<void> {
    const full = this.resolve(key);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, data);
  }

  async delete(key: string): Promise<void> {
    await fs.rm(this.resolve(key), { force: true });
  }

  async get(key: string): Promise<Buffer> {
    return fs.readFile(this.resolve(key));
  }

  read(key: string) {
    return this.get(key);
  }

  private sign(key: string, exp: number): string {
    return createHmac('sha256', this.secret).update(`file:${key}:${exp}`).digest('hex');
  }

  async signedUrl(key: string, ttlSeconds = 3600): Promise<string> {
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    const p = key.split('/').map(encodeURIComponent).join('/');
    return `${this.baseUrl}/api/files/${p}?exp=${exp}&sig=${this.sign(key, exp)}`;
  }

  verify(key: string, exp: number, sig: string): boolean {
    if (!Number.isFinite(exp) || exp < Date.now() / 1000) return false;
    const a = Buffer.from(this.sign(key, exp));
    const b = Buffer.from(sig || '');
    return a.length === b.length && timingSafeEqual(a, b);
  }
}
