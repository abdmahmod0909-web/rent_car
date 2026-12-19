import { Global, Injectable, Logger, Module, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

/**
 * Sends email through Brevo's HTTP API (BREVO_API_KEY) or SMTP (SMTP_URL). Use Brevo on Render: its free plan blocks the
 * SMTP ports. Without either, messages are written to the log in development and refused in production.
 */
@Injectable()
export class MailService {
  private readonly log = new Logger(MailService.name);
  private readonly apiKey?: string;
  private readonly smtp?: nodemailer.Transporter;
  private readonly from: string;
  private readonly production: boolean;

  constructor(config: ConfigService) {
    this.apiKey = config.get<string>('BREVO_API_KEY') || undefined;
    const url = config.get<string>('SMTP_URL');
    if (!this.apiKey && url) this.smtp = nodemailer.createTransport(url);
    this.from = config.getOrThrow<string>('MAIL_FROM');
    this.production = config.get('NODE_ENV') === 'production';
  }

  /** False only in production without a mail provider. */
  get enabled() {
    return !!this.apiKey || !!this.smtp || !this.production;
  }

  async send(to: string, subject: string, text: string): Promise<void> {
    if (this.apiKey) return this.brevo(this.apiKey, to, subject, text);
    if (this.smtp) return void (await this.smtp.sendMail({ from: this.from, to, subject, text }));
    if (this.production) throw new ServiceUnavailableException('Email is not set up on the server yet');
    this.log.log(`[DEV EMAIL] to ${to}: ${subject} — ${text}`);
  }

  private async brevo(key: string, to: string, subject: string, text: string) {
    const [, name, email] = /^(?:(.*?)\s*<)?([^<>\s]+@[^<>\s]+)>?$/.exec(this.from.trim()) ?? [];
    let problem: string;
    try {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST', signal: AbortSignal.timeout(10_000),
        headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ sender: { email, ...(name && { name }) }, to: [{ email: to }], subject, textContent: text }),
      });
      if (res.ok) return;
      problem = `HTTP ${res.status} ${(await res.text()).slice(0, 300)}`;
    } catch (e) {
      problem = (e as Error).message;
    }
    this.log.error(`Brevo refused an email: ${problem}`);
    throw new ServiceUnavailableException('The email could not be sent. Try again in a minute.');
  }
}

@Global()
@Module({ providers: [MailService], exports: [MailService] })
export class MailModule {}
