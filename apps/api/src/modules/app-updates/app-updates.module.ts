import { BadRequestException, Body, ConflictException, Controller, Get, Module, NotFoundException, Param, Patch, Post, Query, Req, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { createHash, randomUUID } from 'crypto';
import type { Request } from 'express';
import { z } from 'zod';
import { AuthUser, CurrentUser, Public, Roles } from '../../common/decorators';
import { PrismaService } from '../../common/prisma/prisma.service';
import { StorageService } from '../../common/storage/storage.service';

/**
 * OTA (hot) updates for the Capacitor apps. Admins publish a zip of the built web app (index.html at the zip root);
 * installed apps ask /app-updates/latest on launch, download the zip (sha256-verified by the plugin) and switch on next start.
 * The plugin rolls back by itself if the new bundle never reports "ready". OTA can only change web code: anything that
 * needs new native code/permissions requires a store release, and `minNativeVersion` keeps such bundles away from old apps.
 */

const MAX_BUNDLE_BYTES = 40 * 1024 * 1024;
const SEMVER = /^\d+\.\d+\.\d+$/;
const PLATFORMS = ['all', 'android', 'ios'] as const;

export const parseVer = (v: string) => v.split('.').map((n) => Number(n));
export const cmpVer = (a: string, b: string) => {
  const x = parseVer(a), y = parseVer(b);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
};

const publishSchema = z.object({
  version: z.string().regex(SEMVER, 'Version must look like 1.2.3'),
  platform: z.enum(PLATFORMS).default('all'),
  minNativeVersion: z.string().regex(SEMVER).default('0.0.0'),
  notes: z.string().max(1000).optional(),
});
const checkSchema = z.object({ platform: z.enum(['android', 'ios']), current: z.string().regex(SEMVER).default('0.0.0'), native: z.string().regex(SEMVER).default('0.0.0') });

@Controller('app-updates')
class AppUpdatesController {
  constructor(private readonly prisma: PrismaService, private readonly storage: StorageService) {}

  /** Newest active bundle that is newer than `current` and compatible with the installed native app version. */
  @Public() @Get('latest')
  async latest(@Query() raw: Record<string, string>) {
    const q = checkSchema.safeParse(raw);
    if (!q.success) throw new BadRequestException(q.error.issues.map((i) => i.message).join(', '));
    const rows = await this.prisma.appBundle.findMany({ where: { active: true, platform: { in: ['all', q.data.platform] } } });
    const best = rows
      .filter((b) => cmpVer(b.version, q.data.current) > 0 && cmpVer(b.minNativeVersion, q.data.native) <= 0)
      .sort((a, b) => cmpVer(b.version, a.version))[0];
    if (!best) return { update: false };
    return { update: true, version: best.version, checksum: best.checksum, notes: best.notes, size: best.sizeBytes, url: await this.storage.signedUrl(best.fileKey, 1800) };
  }
}

@Roles('PLATFORM_ADMIN')
@Controller('admin/app-bundles')
class AppBundlesAdminController {
  constructor(private readonly prisma: PrismaService, private readonly storage: StorageService) {}

  @Get() list() { return this.prisma.appBundle.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }); }

  @Post() @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_BUNDLE_BYTES } }))
  async publish(@CurrentUser() u: AuthUser, @UploadedFile() file: Express.Multer.File | undefined, @Body() raw: Record<string, string>, @Req() req: Request) {
    const body = publishSchema.safeParse(raw);
    if (!body.success) throw new BadRequestException(body.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(', '));
    if (!file) throw new BadRequestException('Upload the bundle as multipart field "file"');
    const buf = file.buffer;
    // zip magic + must contain index.html at the root (entry names are stored uncompressed in zip headers)
    if (buf.length < 100 || buf.readUInt32LE(0) !== 0x04034b50) throw new BadRequestException('Not a zip file');
    if (!buf.includes(Buffer.from('index.html'))) throw new BadRequestException('The zip must contain index.html at its root (zip the contents of dist/, not the folder)');
    const exists = await this.prisma.appBundle.findUnique({ where: { version_platform: { version: body.data.version, platform: body.data.platform } } });
    if (exists) throw new ConflictException('This version already exists for that platform. Bump the version.');
    const checksum = createHash('sha256').update(buf).digest('hex');
    const fileKey = `ota/${body.data.platform}/${body.data.version}-${randomUUID()}.zip`;
    await this.storage.put(fileKey, buf, 'application/zip');
    const b = await this.prisma.appBundle.create({ data: { ...body.data, fileKey, checksum, sizeBytes: buf.length, createdById: u.id } });
    await this.prisma.auditLog.create({ data: { actorId: u.id, action: 'APP_BUNDLE_PUBLISHED', entity: 'AppBundle', entityId: b.id, meta: { version: b.version, platform: b.platform, checksum }, ip: req.ip } });
    return b;
  }

  /** Pull a bad release: apps that have not downloaded it yet stop receiving it. (Devices already on it need a newer version.) */
  @Patch(':id')
  async toggle(@Param('id') id: string, @CurrentUser() u: AuthUser, @Body() body: { active?: boolean }, @Req() req: Request) {
    if (typeof body?.active !== 'boolean') throw new BadRequestException('active must be a boolean');
    const found = await this.prisma.appBundle.findUnique({ where: { id } });
    if (!found) throw new NotFoundException();
    const b = await this.prisma.appBundle.update({ where: { id }, data: { active: body.active } });
    await this.prisma.auditLog.create({ data: { actorId: u.id, action: body.active ? 'APP_BUNDLE_ACTIVATED' : 'APP_BUNDLE_DEACTIVATED', entity: 'AppBundle', entityId: id, meta: { version: b.version }, ip: req.ip } });
    return b;
  }
}

@Module({ controllers: [AppUpdatesController, AppBundlesAdminController] })
export class AppUpdatesModule {}
