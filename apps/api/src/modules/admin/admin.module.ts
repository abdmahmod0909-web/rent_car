import { Body, Controller, Get, Module, NotFoundException, Param, Patch, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { storeStatusSchema } from '@rentgo/shared';
import { AuthUser, CurrentUser, Roles } from '../../common/decorators';
import { ZodPipe } from '../../common/pipes/zod.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';

/** Minimal admin endpoints needed for store approval. The full dashboard is built in the admin step. */
@Roles('PLATFORM_ADMIN')
@Controller('admin')
class AdminController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('stores')
  stores(@Query('status') status?: string) {
    return this.prisma.store.findMany({
      where: status ? { status: status as never } : {},
      include: { documents: { select: { id: true, type: true } }, owner: { select: { id: true, fullName: true, email: true, phone: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  @Patch('stores/:id/status')
  async setStatus(
    @Param('id') id: string,
    @Body(new ZodPipe(storeStatusSchema)) body: { status: 'APPROVED' | 'REJECTED' | 'SUSPENDED'; reason?: string },
    @CurrentUser() admin: AuthUser,
    @Req() req: Request,
  ) {
    const store = await this.prisma.store.findUnique({ where: { id } });
    if (!store) throw new NotFoundException();
    const [updated] = await this.prisma.$transaction([
      this.prisma.store.update({ where: { id }, data: { status: body.status, rejectionReason: body.status === 'APPROVED' ? null : body.reason ?? null } }),
      this.prisma.auditLog.create({
        data: { actorId: admin.id, action: `STORE_${body.status}`, entity: 'Store', entityId: id, meta: { from: store.status, reason: body.reason ?? null }, ip: req.ip },
      }),
    ]);
    return updated;
  }
}

@Module({ controllers: [AdminController] })
export class AdminModule {}
