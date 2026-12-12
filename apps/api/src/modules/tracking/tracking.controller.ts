import { Body, Controller, Get, Headers, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { locationBatchSchema } from '@rentgo/shared';
import { AuthUser, CurrentUser, Public, Roles } from '../../common/decorators';
import { ZodPipe } from '../../common/pipes/zod.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TrackingService } from './tracking.service';

const deviceSchema = locationBatchSchema.extend({ carId: z.string(), deviceId: z.string().min(1).max(100) });

@Controller('tracking')
export class TrackingController {
  constructor(private readonly tracking: TrackingService, private readonly prisma: PrismaService) {}

  @Get('config') cfg() { return this.tracking.config$(); }

  @Roles('RENTAL_OWNER') @Get('live') live(@CurrentUser() u: AuthUser) { return this.tracking.live(u.id); }

  /** Hardware GPS trackers authenticate with a shared key (TRACKER_API_KEY) instead of a user token. */
  @Public() @Post('device/points')
  device(@Headers('x-tracker-key') key: string | undefined, @Body(new ZodPipe(deviceSchema)) b: z.infer<typeof deviceSchema>) {
    return this.tracking.ingestFromDevice(key, b.carId, b.deviceId, b.points);
  }

  @Roles('CUSTOMER') @Post(':bookingId/points')
  async points(@Param('bookingId') id: string, @CurrentUser() u: AuthUser, @Body(new ZodPipe(locationBatchSchema)) b: z.infer<typeof locationBatchSchema>) {
    // the phone of the renter is the source for APP points: only the booking's customer may post
    if (!(await this.prisma.booking.count({ where: { id, customerId: u.id } }))) throw new NotFoundException();
    return this.tracking.ingest(id, b.points, 'APP');
  }

  @Get(':bookingId') get(@Param('bookingId') id: string, @CurrentUser() u: AuthUser, @Query('since') since?: string) { return this.tracking.forBooking(id, u, since); }
}
