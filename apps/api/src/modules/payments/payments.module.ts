import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { onlinePayments } from '../../common/store-fees';
import { BookingsModule } from '../bookings/bookings.module';
import { ContractsModule } from '../contracts/contracts.module';
import { PaymentsController } from './payments.controller';
import { PAYMENT_PROVIDER, PaymentsService } from './payments.service';
import { HyperPayProvider } from './providers/hyperpay.provider';
import { MockProvider } from './providers/mock.provider';
import { PayTabsProvider } from './providers/paytabs.provider';
import type { PaymentProvider } from './providers/provider.interface';
import { StripeProvider } from './providers/stripe.provider';

export function createProvider(c: ConfigService): PaymentProvider {
  const need = (k: string) => {
    const v = c.get<string>(k);
    if (!v) throw new Error(`${k} is required for PAYMENT_PROVIDER=${c.get('PAYMENT_PROVIDER')}`);
    return v;
  };
  switch (c.get('PAYMENT_PROVIDER')) {
    case 'hyperpay':
      return new HyperPayProvider({ baseUrl: need('HYPERPAY_BASE_URL'), entityId: need('HYPERPAY_ENTITY_ID'), accessToken: need('HYPERPAY_ACCESS_TOKEN'), webhookSecretHex: c.get('HYPERPAY_WEBHOOK_SECRET') });
    case 'paytabs':
      return new PayTabsProvider({ baseUrl: need('PAYTABS_BASE_URL'), profileId: need('PAYTABS_PROFILE_ID'), serverKey: need('PAYTABS_SERVER_KEY') });
    case 'stripe':
      return new StripeProvider(need('STRIPE_SECRET_KEY'), c.get('STRIPE_WEBHOOK_SECRET'));
    default:
      if (c.get('NODE_ENV') === 'production' && onlinePayments(c)) throw new Error('PAYMENT_PROVIDER=mock is not allowed in production');
      return new MockProvider();
  }
}

@Module({
  imports: [BookingsModule, ContractsModule],
  controllers: [PaymentsController],
  providers: [PaymentsService, { provide: PAYMENT_PROVIDER, inject: [ConfigService], useFactory: createProvider }],
  exports: [PaymentsService],
})
export class PaymentsModule {}
