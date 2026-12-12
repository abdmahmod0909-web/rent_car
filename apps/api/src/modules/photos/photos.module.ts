import { Module } from '@nestjs/common';
import { BookingsModule } from '../bookings/bookings.module';
import { PhotosController } from './photos.controller';
import { PhotosService } from './photos.service';

@Module({ imports: [BookingsModule], controllers: [PhotosController], providers: [PhotosService], exports: [PhotosService] })
export class PhotosModule {}
