import { Body, Controller, Post, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { quoteRequestSchema, type QuoteRequest } from '@rentgo/shared';
import { Public } from '../../common/decorators';
import { ZodPipe } from '../../common/pipes/zod.pipe';
import { OptionalJwtGuard } from '../../common/guards/optional-jwt.guard';
import { UseGuards } from '@nestjs/common';
import { PricingService } from './pricing.service';

@Controller('pricing')
export class PricingController {
  constructor(private readonly pricing: PricingService) {}

  /** Public price preview. If a token is sent, offers addressed to that user can be applied. */
  @Public() @UseGuards(OptionalJwtGuard) @Throttle({ default: { limit: 60, ttl: 60_000 } }) @Post('quote')
  quote(@Body(new ZodPipe(quoteRequestSchema)) body: QuoteRequest, @Req() req: Request & { user?: { id: string } }) {
    return this.pricing.buildQuote(body, req.user?.id);
  }
}
