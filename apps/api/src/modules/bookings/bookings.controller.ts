import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { BOOKING_STATUSES, createBookingSchema, reviewSchema, statusChangeSchema, type CreateBookingInput, type StatusChangeInput } from '@rentgo/shared';
import { AuthUser, CurrentUser, Roles } from '../../common/decorators';
import { ZodPipe } from '../../common/pipes/zod.pipe';
import { BookingsService } from './bookings.service';

const listSchema = z.object({
  status: z.enum(BOOKING_STATUSES).optional(),
  from: z.coerce.date().optional(), to: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
type ListQuery = z.infer<typeof listSchema>;

@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Roles('CUSTOMER') @Post()
  create(@CurrentUser() u: AuthUser, @Body(new ZodPipe(createBookingSchema)) b: CreateBookingInput) { return this.bookings.create(u.id, b); }

  @Roles('CUSTOMER') @Get('mine')
  mine(@CurrentUser() u: AuthUser, @Query(new ZodPipe(listSchema)) q: ListQuery) { return this.bookings.listMine(u.id, q); }

  @Roles('RENTAL_OWNER') @Get('store')
  store(@CurrentUser() u: AuthUser, @Query(new ZodPipe(listSchema)) q: ListQuery) { return this.bookings.listForStore(u.id, q); }

  @Get(':id') detail(@Param('id') id: string, @CurrentUser() u: AuthUser) { return this.bookings.detail(id, u); }

  @Post(':id/status')
  status(@Param('id') id: string, @CurrentUser() u: AuthUser, @Body(new ZodPipe(statusChangeSchema)) b: StatusChangeInput, @Req() req: Request) {
    return this.bookings.transition(id, b.to, u, { note: b.note, depositDeduction: b.depositDeduction, meta: { ip: req.ip ?? '', userAgent: req.headers['user-agent'] ?? '' } });
  }

  @Post(':id/dispute')
  dispute(@Param('id') id: string, @CurrentUser() u: AuthUser, @Body(new ZodPipe(z.object({ reason: z.string().min(5).max(2000) }))) b: { reason: string }) {
    return this.bookings.openDispute(id, u, b.reason);
  }

  @Post(':id/reviews')
  review(@Param('id') id: string, @CurrentUser() u: AuthUser, @Body(new ZodPipe(reviewSchema)) b: { rating: number; comment?: string }) {
    return this.bookings.review(id, u, b.rating, b.comment);
  }
}
