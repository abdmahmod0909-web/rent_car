import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../common/config/env';

/** SMS sender. Without SMS_PROVIDER_KEY codes are logged in development and refused in production. Plug a real provider in send(). */
@Injectable()
export class SmsService {
  private readonly log = new Logger(SmsService.name);
  constructor(private readonly config: ConfigService<Env, true>) {}

  async send(to: string, message: string): Promise<void> {
    if (!this.config.get('SMS_PROVIDER_KEY', { infer: true })) {
      if (this.config.get('NODE_ENV', { infer: true }) === 'production') throw new ServiceUnavailableException('SMS codes are not available. Use your email instead.');
      if (this.config.get('OTP_DEV_LOG', { infer: true })) this.log.warn(`[DEV SMS] to ${to}: ${message}`);
      return;
    }
    // TODO(provider): call the SMS gateway (e.g. Unifonic / Twilio) here.
    throw new Error('SMS provider not implemented');
  }
}
