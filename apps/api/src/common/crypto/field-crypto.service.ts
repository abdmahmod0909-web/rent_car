import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'crypto';
import type { Env } from '../config/env';

/** AES-256-GCM field encryption for PII (national ID, license). Format: v1:<iv>:<tag>:<ciphertext> (base64). */
@Injectable()
export class FieldCryptoService {
  private readonly key: Buffer;
  constructor(config: ConfigService<Env, true>) {
    this.key = Buffer.from(config.getOrThrow<string>('FIELD_ENCRYPTION_KEY'), 'hex');
  }

  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', this.key, iv);
    const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
    return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), enc.toString('base64')].join(':');
  }

  decrypt(payload: string): string {
    const [v, iv, tag, data] = payload.split(':');
    if (v !== 'v1' || !iv || !tag || !data) throw new Error('Unsupported ciphertext');
    const d = createDecipheriv('aes-256-gcm', this.key, Buffer.from(iv, 'base64'));
    d.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8');
  }

  /** Show only the last 3 characters, e.g. "*******123". */
  static mask(plain: string): string {
    return plain.length <= 3 ? '***' : '*'.repeat(plain.length - 3) + plain.slice(-3);
  }

  /** Keyed HMAC for OTP hashing (not reversible). */
  hmac(value: string): string {
    return createHmac('sha256', this.key).update(value).digest('hex');
  }

  static sha256(value: string): string {
    return createHash('sha256').update(value).digest('hex');
  }
}
