import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { App, cert, initializeApp } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import type { NotifyInput } from './notifications.service';

/**
 * Firebase Cloud Messaging for Android + iOS (APNs is configured inside the Firebase console: upload your
 * APNs auth key + APNS_KEY_ID / APNS_TEAM_ID there) and web push. Without FCM_* credentials it only logs.
 */
@Injectable()
export class FcmService {
  private readonly log = new Logger(FcmService.name);
  private readonly app?: App;

  constructor(config: ConfigService) {
    const projectId = config.get<string>('FCM_PROJECT_ID');
    const clientEmail = config.get<string>('FCM_CLIENT_EMAIL');
    const privateKey = config.get<string>('FCM_PRIVATE_KEY')?.replace(/\\n/g, '\n');
    if (projectId && clientEmail && privateKey) {
      this.app = initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) }, 'rentgo');
    }
  }

  /** Returns the tokens FCM reports as invalid so the caller can delete them. */
  async send(tokens: string[], n: NotifyInput): Promise<string[]> {
    if (!this.app) {
      this.log.log(`[DEV PUSH] -> ${tokens.length} device(s): ${n.title} — ${n.body}`);
      return [];
    }
    const data = Object.fromEntries(Object.entries({ ...n.data, type: n.type }).map(([k, v]) => [k, String(v)]));
    const res = await getMessaging(this.app).sendEachForMulticast({
      tokens,
      notification: { title: n.title, body: n.body },
      data,
      android: { priority: 'high' },
      apns: { headers: { 'apns-priority': '10' } },
    });
    return res.responses.flatMap((r, i) =>
      !r.success && /registration-token-not-registered|invalid-argument/.test(r.error?.code ?? '') ? [tokens[i]!] : [],
    );
  }
}
