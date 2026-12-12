import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { z } from 'zod';
import {
  blockedDateSchema, carSchema, carSearchSchema, updateCarSchema,
  type CarInput, type CarSearchInput, type UpdateCarInput,
} from '@rentgo/shared';
import { AuthUser, CurrentUser, Public, Roles } from '../../common/decorators';
import { ZodPipe } from '../../common/pipes/zod.pipe';
import { MAX_UPLOAD_BYTES } from '../../common/storage/file-type';
import { CarsService } from './cars.service';

const reorderSchema = z.object({ ids: z.array(z.string()).min(1) });
const upload = () => FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } });

/** Owner-facing car management. Declared before the public ":id" route so "mine" is not captured as an id. */
@Roles('RENTAL_OWNER')
@Controller('cars/mine')
export class OwnerCarsController {
  constructor(private readonly cars: CarsService) {}

  @Post() create(@CurrentUser() u: AuthUser, @Body(new ZodPipe(carSchema)) b: CarInput) { return this.cars.create(u.id, b); }
  @Get() list(@CurrentUser() u: AuthUser) { return this.cars.mine(u.id); }
  @Get(':id') one(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.cars.mineOne(u.id, id); }
  @Patch(':id') update(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(updateCarSchema)) b: UpdateCarInput) { return this.cars.update(u.id, id, b); }
  @Delete(':id') remove(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.cars.remove(u.id, id); }

  @Post(':id/images') @UseInterceptors(upload())
  addImage(@CurrentUser() u: AuthUser, @Param('id') id: string, @UploadedFile() f: Express.Multer.File) { return this.cars.addImage(u.id, id, f); }
  @Put(':id/images/order')
  reorder(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(reorderSchema)) b: { ids: string[] }) { return this.cars.reorderImages(u.id, id, b.ids); }
  @Delete(':id/images/:imageId')
  removeImage(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('imageId') imageId: string) { return this.cars.removeImage(u.id, id, imageId); }

  @Get(':id/blocked') blocked(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.cars.listBlocked(u.id, id); }
  @Post(':id/blocked')
  addBlocked(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(blockedDateSchema)) b: { from: Date; to: Date; reason?: string }) { return this.cars.addBlocked(u.id, id, b); }
  @Delete(':id/blocked/:blockId')
  removeBlocked(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('blockId') blockId: string) { return this.cars.removeBlocked(u.id, id, blockId); }
}

@Public()
@Controller('cars')
export class PublicCarsController {
  constructor(private readonly cars: CarsService) {}

  @Get() search(@Query(new ZodPipe(carSearchSchema)) q: CarSearchInput) { return this.cars.search(q); }
  @Get(':id') one(@Param('id') id: string) { return this.cars.publicGet(id); }
}
