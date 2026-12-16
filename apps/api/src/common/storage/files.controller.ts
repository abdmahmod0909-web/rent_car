import { Controller, ForbiddenException, Get, NotFoundException, Param, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '../decorators';
import { sniff } from './file-type';
import { LocalStorageService } from './local-storage.service';

/** Serves files for the LOCAL storage driver only, and only with a valid unexpired signature. */
@Public()
@Controller('files')
export class FilesController {
  constructor(private readonly storage: LocalStorageService) {}

  @Get('*')
  async get(@Param('0') key: string, @Query('exp') exp: string, @Query('sig') sig: string, @Res() res: Response) {
    if (!this.storage.verify(key, Number(exp), sig)) throw new ForbiddenException('Invalid or expired link');
    let data: Buffer;
    try {
      data = await this.storage.read(key);
    } catch {
      throw new NotFoundException();
    }
    res.setHeader('Content-Type', sniff(data)?.mime ?? 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // The web client is served from another site; helmet's default (same-origin) would block these in <img>. Access is still gated by the signed URL.
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(data);
  }
}
