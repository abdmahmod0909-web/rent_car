import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { signContractSchema, type SignContractInput } from '@rentgo/shared';
import { AuthUser, CurrentUser } from '../../common/decorators';
import { ZodPipe } from '../../common/pipes/zod.pipe';
import { ContractsService } from './contracts.service';

@Controller('bookings/:id/contract')
export class ContractsController {
  constructor(private readonly contracts: ContractsService) {}

  @Get() view(@Param('id') id: string, @CurrentUser() u: AuthUser) { return this.contracts.view(id, u.id, u.role); }
  @Get('pdf') pdf(@Param('id') id: string, @CurrentUser() u: AuthUser) { return this.contracts.pdfUrl(id, u.id, u.role); }

  /** Customer signs after scrolling to the end and ticking "I have read and agree". */
  @Post('sign')
  sign(@Param('id') id: string, @CurrentUser() u: AuthUser, @Body(new ZodPipe(signContractSchema)) b: SignContractInput, @Req() req: Request) {
    return this.contracts.sign(id, u.id, b, { ip: req.ip ?? '', userAgent: req.headers['user-agent'] ?? '' });
  }
}
