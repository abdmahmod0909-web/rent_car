import { randomUUID } from 'crypto';
import type { CheckoutInput, CheckoutResult, ParsedWebhook, PaymentProvider, StatusResult } from './provider.interface';

/** Development/test gateway: every payment succeeds instantly. Never use in production. */
export class MockProvider implements PaymentProvider {
  readonly name = 'mock';
  readonly methods = ['CARD', 'APPLE_PAY', 'GOOGLE_PAY'] as const;
  async checkout(i: CheckoutInput): Promise<CheckoutResult> {
    return { providerRef: `mock_${randomUUID()}`, status: i.amountFils > 0 ? 'CAPTURED' : 'FAILED' };
  }
  async fetchStatus(): Promise<StatusResult> { return { status: 'CAPTURED' }; }
  async refund(): Promise<{ providerRef: string }> { return { providerRef: `mock_refund_${randomUUID()}` }; }
  parseWebhook(): ParsedWebhook | null { return null; }
}
