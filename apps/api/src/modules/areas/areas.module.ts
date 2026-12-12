import { Controller, Get, Module } from '@nestjs/common';
import { Public } from '../../common/decorators';
import { PrismaService } from '../../common/prisma/prisma.service';

/** Platform-defined driving areas (cities/governorates) customers can choose at booking. Polygons are managed by admins. */
@Controller('areas')
class AreasController {
  constructor(private readonly prisma: PrismaService) {}

  @Public() @Get()
  list() {
    return this.prisma.allowedArea.findMany({
      where: { active: true },
      select: { id: true, type: true, nameEn: true, nameAr: true, centerLat: true, centerLng: true, radiusKm: true },
      orderBy: { nameEn: 'asc' },
    });
  }
}

@Module({ controllers: [AreasController] })
export class AreasModule {}
