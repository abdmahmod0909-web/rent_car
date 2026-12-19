import { Controller, Get, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { validateEnv } from './common/config/env';
import { CryptoModule } from './common/crypto/crypto.module';
import { Public } from './common/decorators';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { MailModule } from './common/mail/mail.service';
import { PrismaModule } from './common/prisma/prisma.service';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { StorageModule } from './common/storage/storage.module';
import { StoresModule } from './modules/stores/stores.module';
import { CarsModule } from './modules/cars/cars.module';
import { AreasModule } from './modules/areas/areas.module';
import { AppUpdatesModule } from './modules/app-updates/app-updates.module';
import { AdminModule } from './modules/admin/admin.module';
import { DiscountsModule } from './modules/discounts/discounts.module';
import { PricingModule } from './modules/pricing/pricing.module';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { ContractsModule } from './modules/contracts/contracts.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { PhotosModule } from './modules/photos/photos.module';
import { TrackingModule } from './modules/tracking/tracking.module';
import { ChatModule } from './modules/chat/chat.module';

@Public()
@Controller('health')
class HealthController {
  @Get() ok() {
    return { status: 'ok' };
  }
}

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    EventEmitterModule.forRoot(),
    ScheduleModule.forRoot(),
    PrismaModule,
    CryptoModule,
    MailModule,
    AuthModule,
    StorageModule,
    UsersModule,
    StoresModule,
    CarsModule,
    AreasModule,
    AppUpdatesModule,
    AdminModule,
    DiscountsModule,
    PricingModule,
    NotificationsModule,
    ContractsModule,
    BookingsModule,
    PaymentsModule,
    PhotosModule,
    TrackingModule,
    ChatModule,
  ],
  controllers: [HealthController],
  providers: [
    // Order matters: throttle → authenticate → authorize by role.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
