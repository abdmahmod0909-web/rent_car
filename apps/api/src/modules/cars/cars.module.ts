import { Module } from '@nestjs/common';
import { CarsService } from './cars.service';
import { OwnerCarsController, PublicCarsController } from './cars.controller';

@Module({ controllers: [OwnerCarsController, PublicCarsController], providers: [CarsService], exports: [CarsService] })
export class CarsModule {}
