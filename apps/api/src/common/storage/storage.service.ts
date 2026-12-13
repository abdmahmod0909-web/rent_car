import { Injectable } from '@nestjs/common';

/**
 * Storage abstraction. Keys are opaque paths like "cars/<carId>/<uuid>.jpg".
 * Files are never public: clients get time-limited signed URLs.
 */
@Injectable()
export abstract class StorageService {
  abstract put(key: string, data: Buffer, contentType: string): Promise<void>;
  abstract get(key: string): Promise<Buffer>;
  abstract delete(key: string): Promise<void>;
  abstract signedUrl(key: string, ttlSeconds?: number): Promise<string>;
}
