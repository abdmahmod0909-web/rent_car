import { ConfigService } from '@nestjs/config';
import { MailService } from '../src/common/mail/mail.service';

const make = (env: object) => new MailService({ get: (k: string) => (env as any)[k], getOrThrow: (k: string) => (env as any)[k] } as unknown as ConfigService);

describe('MailService', () => {
  afterEach(() => jest.restoreAllMocks());
  const brevo = { BREVO_API_KEY: 'secret-key', MAIL_FROM: 'Rentee <me@example.com>', NODE_ENV: 'production' };

  it('sends through the Brevo API with the configured sender', async () => {
    const f = jest.spyOn(global, 'fetch').mockResolvedValue(new Response('{}', { status: 201 }));
    await make(brevo).send('c@example.com', 'Hi', 'Body');
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect((init!.headers as any)['api-key']).toBe('secret-key');
    expect(JSON.parse(init!.body as string)).toEqual({ sender: { name: 'Rentee', email: 'me@example.com' }, to: [{ email: 'c@example.com' }], subject: 'Hi', textContent: 'Body' });
  });
  it('reports a refusal without leaking the key', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response('{"message":"sender not valid"}', { status: 400 }));
    await expect(make(brevo).send('c@example.com', 'Hi', 'Body')).rejects.toThrow('could not be sent');
  });
  it('never writes messages to the log in production', async () => {
    const m = make({ MAIL_FROM: 'x@example.com', NODE_ENV: 'production' });
    expect(m.enabled).toBe(false);
    await expect(m.send('c@example.com', 'Hi', 'Body')).rejects.toThrow('not set up');
  });
});
