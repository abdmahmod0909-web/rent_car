import { Body, Controller, Delete, Get, Param, Patch, Post, Put, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { createStoreSchema, deliverySettingsSchema, updateStoreSchema, type CreateStoreInput, type DeliverySettingsInput, type UpdateStoreInput } from '@rentgo/shared';
import { AuthUser, CurrentUser, Public, Roles } from '../../common/decorators';
import { ZodPipe } from '../../common/pipes/zod.pipe';
import { MAX_UPLOAD_BYTES } from '../../common/storage/file-type';
import { StoresService } from './stores.service';

const upload = () => FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } });

@Controller('stores')
export class StoresController {
  constructor(private readonly stores: StoresService) {}

  @Roles('RENTAL_OWNER') @Post()
  create(@CurrentUser() u: AuthUser, @Body(new ZodPipe(createStoreSchema)) body: CreateStoreInput) {
    return this.stores.create(u.id, body);
  }

  @Roles('RENTAL_OWNER') @Get('me')
  mine(@CurrentUser() u: AuthUser) {
    return this.stores.mine(u.id);
  }

  @Roles('RENTAL_OWNER') @Patch('me')
  update(@CurrentUser() u: AuthUser, @Body(new ZodPipe(updateStoreSchema)) body: UpdateStoreInput) {
    return this.stores.update(u.id, body);
  }

  @Roles('RENTAL_OWNER') @Put('me/delivery')
  delivery(@CurrentUser() u: AuthUser, @Body(new ZodPipe(deliverySettingsSchema)) body: DeliverySettingsInput) {
    return this.stores.setDelivery(u.id, body);
  }

  @Roles('RENTAL_OWNER') @Post('me/contract-pdf') @UseInterceptors(upload())
  contractPdf(@CurrentUser() u: AuthUser, @UploadedFile() file: Express.Multer.File) {
    return this.stores.setContractPdf(u.id, file);
  }

  @Roles('RENTAL_OWNER') @Post('me/logo') @UseInterceptors(upload())
  logo(@CurrentUser() u: AuthUser, @UploadedFile() file: Express.Multer.File) {
    return this.stores.setLogo(u.id, file);
  }

  @Roles('RENTAL_OWNER') @Post('me/documents') @UseInterceptors(upload())
  addDoc(@CurrentUser() u: AuthUser, @Body('type') type: string, @UploadedFile() file: Express.Multer.File) {
    return this.stores.addDocument(u.id, type, file);
  }

  @Roles('RENTAL_OWNER') @Delete('me/documents/:id')
  removeDoc(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.stores.removeDocument(u.id, id);
  }

  @Public() @Get(':id')
  publicGet(@Param('id') id: string) {
    return this.stores.publicGet(id);
  }
}
