import { Controller, Get, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { validateEnv } from './common/config/env';
import { CryptoModule } from './common/crypto/crypto.module';
import { Public } from './common/decorators';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { PrismaModule } from './common/prisma/prisma.service';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { StorageModule } from './common/storage/storage.module';
import { StoresModule } from './modules/stores/stores.module';
import { CarsModule } from './modules/cars/cars.module';
import { AreasModule } from './modules/areas/areas.module';
import { AdminModule } from './modules/admin/admin.module';
import { DiscountsModule } from './modules/discounts/discounts.module';
import { PricingModule } from './modules/pricing/pricing.module';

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
    PrismaModule,
    CryptoModule,
    AuthModule,
    StorageModule,
    UsersModule,
    StoresModule,
    CarsModule,
    AreasModule,
    AdminModule,
    DiscountsModule,
    PricingModule,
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
