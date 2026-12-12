import { Body, Controller, Get, Headers, HttpCode, Param, Post, RawBodyRequest, Req, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { z } from 'zod';
import { AuthUser, CurrentUser, Public, Roles } from '../../common/decorators';
import { ZodPipe } from '../../common/pipes/zod.pipe';
import { MAX_UPLOAD_BYTES } from '../../common/storage/file-type';
import { PaymentsService } from './payments.service';

const checkoutSchema = z.object({ bookingId: z.string(), method: z.enum(['CARD', 'APPLE_PAY', 'GOOGLE_PAY', 'CLIQ', 'CASH_ON_PICKUP']) });

@Controller()
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Roles('CUSTOMER') @Get('payments/methods/:bookingId')
  methods(@Param('bookingId') id: string, @CurrentUser() u: AuthUser) { return this.payments.availableMethods(id, u.id); }

  @Roles('CUSTOMER') @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Post('payments/checkout')
  checkout(@CurrentUser() u: AuthUser, @Body(new ZodPipe(checkoutSchema)) b: z.infer<typeof checkoutSchema>, @Headers('idempotency-key') key?: string) {
    return this.payments.checkout(b.bookingId, u.id, b.method, key);
  }

  @Roles('CUSTOMER') @HttpCode(200) @Post('payments/:id/confirm')
  confirm(@Param('id') id: string, @CurrentUser() u: AuthUser) { return this.payments.confirm(id, u.id); }

  @Roles('CUSTOMER') @Post('payments/:id/cliq-proof') @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } }))
  cliqProof(@Param('id') id: string, @CurrentUser() u: AuthUser, @UploadedFile() f: Express.Multer.File, @Body('reference') ref?: string) {
    return this.payments.submitCliqProof(id, u.id, f, ref);
  }

  @Get('bookings/:id/payments') forBooking(@Param('id') id: string, @CurrentUser() u: AuthUser) { return this.payments.forBooking(id, u.id, u.role); }
  @Get('bookings/:id/receipt') receipt(@Param('id') id: string, @CurrentUser() u: AuthUser) { return this.payments.receiptUrl(id, u.id, u.role); }

  /** Gateway callbacks. Signature-verified and idempotent; needs the raw body (rawBody: true in main.ts). */
  @Public() @HttpCode(200) @Post('webhooks/:provider')
  webhook(@Param('provider') provider: string, @Req() req: RawBodyRequest<Request>) {
    return this.payments.handleWebhook(provider, req.rawBody ?? Buffer.alloc(0), req.headers);
  }
}
