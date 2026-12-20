import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BookingsModule } from '../bookings/bookings.module';
import { PaymentsModule } from '../payments/payments.module';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { OwnerController } from './owner.controller';

@Module({ imports: [AuthModule, BookingsModule, PaymentsModule], controllers: [AdminController, OwnerController], providers: [AdminService] })
export class AdminModule {}
