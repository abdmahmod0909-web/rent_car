import { Body, Controller, Get, Param, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { z } from 'zod';
import { AuthUser, CurrentUser } from '../../common/decorators';
import { ZodPipe } from '../../common/pipes/zod.pipe';
import { MAX_UPLOAD_BYTES } from '../../common/storage/file-type';
import { PhotosService } from './photos.service';

const metaSchema = z.object({
  angle: z.string(), phase: z.string(), captureToken: z.string().min(10),
  capturedAt: z.coerce.date(),
  lat: z.coerce.number().min(-90).max(90).optional(), lng: z.coerce.number().min(-180).max(180).optional(),
});

@Controller('bookings/:id/photos')
export class PhotosController {
  constructor(private readonly photos: PhotosService) {}

  @Get() status(@Param('id') id: string, @CurrentUser() u: AuthUser) { return this.photos.status(id, u); }
  @Get('capture-token') token(@Param('id') id: string, @CurrentUser() u: AuthUser) { return this.photos.captureToken(id, u.id, u.role); }

  @Post() @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } }))
  upload(@Param('id') id: string, @CurrentUser() u: AuthUser, @UploadedFile() file: Express.Multer.File, @Body(new ZodPipe(metaSchema)) meta: z.infer<typeof metaSchema>) {
    return this.photos.upload(id, u, file, meta);
  }
}
