import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { storeStatusSchema } from '@rentgo/shared';
import { AuthUser, CurrentUser, Roles } from '../../common/decorators';
import { ZodPipe } from '../../common/pipes/zod.pipe';
import { AdminService } from './admin.service';

const pg = { page: z.coerce.number().int().min(1).optional(), pageSize: z.coerce.number().int().min(1).max(100).optional() };
const polygon = z.object({ type: z.enum(['Polygon', 'MultiPolygon']), coordinates: z.array(z.any()).min(1) });
const areaSchema = z.object({
  type: z.enum(['CITY', 'RADIUS']), nameEn: z.string().min(2).max(80), nameAr: z.string().min(2).max(80), active: z.boolean().default(true),
  polygon: polygon.optional(), centerLat: z.number().min(-90).max(90).optional(), centerLng: z.number().min(-180).max(180).optional(), radiusKm: z.number().positive().max(1000).optional(),
}).superRefine((v, ctx) => {
  if (v.type === 'CITY' && !v.polygon) ctx.addIssue({ code: 'custom', path: ['polygon'], message: 'polygon is required for CITY' });
  if (v.type === 'RADIUS' && (v.centerLat == null || v.centerLng == null || !v.radiusKm)) ctx.addIssue({ code: 'custom', path: ['radiusKm'], message: 'center and radius are required for RADIUS' });
});
const ip = (r: Request) => r.ip;

@Roles('PLATFORM_ADMIN')
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('overview') overview(@Query('days') days?: string) { return this.admin.overview(days ? Math.min(Number(days), 365) : 30); }

  @Get('stores') stores(@Query(new ZodPipe(z.object({ status: z.string().optional(), q: z.string().optional(), ...pg }))) q: any) { return this.admin.stores(q); }
  @Get('stores/:id') store(@Param('id') id: string) { return this.admin.store(id); }
  @Patch('stores/:id/status') storeStatus(@Param('id') id: string, @CurrentUser() u: AuthUser, @Body(new ZodPipe(storeStatusSchema)) b: { status: 'APPROVED' | 'REJECTED' | 'SUSPENDED'; reason?: string }, @Req() r: Request) { return this.admin.setStoreStatus(u.id, id, b.status, b.reason, ip(r)); }

  @Post('stores/:id/fee-payment')
  feePayment(@Param('id') id: string, @CurrentUser() u: AuthUser, @Body(new ZodPipe(z.object({ amount: z.number().min(0.001).max(1_000_000), reference: z.string().trim().min(2).max(100) }))) b: { amount: number; reference: string }, @Req() r: Request) {
    return this.admin.recordFeePayment(u.id, id, b.amount, b.reference, ip(r));
  }

  @Get('users') users(@Query(new ZodPipe(z.object({ role: z.string().optional(), status: z.string().optional(), q: z.string().optional(), ...pg }))) q: any) { return this.admin.users(q); }
  @Get('users/:id') user(@Param('id') id: string) { return this.admin.user(id); }
  @Patch('users/:id/status') userStatus(@Param('id') id: string, @CurrentUser() u: AuthUser, @Body(new ZodPipe(z.object({ status: z.enum(['ACTIVE', 'BLOCKED']), reason: z.string().max(500).optional() }))) b: { status: 'ACTIVE' | 'BLOCKED'; reason?: string }, @Req() r: Request) { return this.admin.setUserStatus(u.id, id, b.status, b.reason, ip(r)); }
  @Post('users/:id/reset-password') resetPassword(@Param('id') id: string, @CurrentUser() u: AuthUser, @Req() r: Request) { return this.admin.resetUserPassword(u.id, id, ip(r)); }
  @Delete('users/:id') deleteUser(@Param('id') id: string, @CurrentUser() u: AuthUser, @Req() r: Request) { return this.admin.deleteUser(u.id, id, ip(r)); }
  @Post('users/:id/verify') verify(@Param('id') id: string, @CurrentUser() u: AuthUser, @Req() r: Request) { return this.admin.verifyCustomer(u.id, id, ip(r)); }

  @Get('orders') orders(@Query(new ZodPipe(z.object({ status: z.string().optional(), storeId: z.string().optional(), from: z.coerce.date().optional(), to: z.coerce.date().optional(), q: z.string().optional(), ...pg }))) q: any) { return this.admin.orders(q); }

  @Get('payments') payments(@Query(new ZodPipe(z.object({ status: z.string().optional(), method: z.string().optional(), ...pg }))) q: any) { return this.admin.payments_(q); }
  @Post('payments/:id/confirm-cliq') cliq(@Param('id') id: string, @CurrentUser() u: AuthUser, @Req() r: Request) { return this.admin.confirmCliq(u.id, id, ip(r)); }
  @Get('ledger') ledger(@Query(new ZodPipe(z.object({ type: z.string().optional(), storeId: z.string().optional(), bookingId: z.string().optional(), ...pg }))) q: any) { return this.admin.ledger(q); }
  @Get('finance') finance() { return this.admin.finance(); }
  @Get('refunds') refunds(@Query(new ZodPipe(z.object(pg))) q: any) { return this.admin.refunds(q); }
  @Get('payouts') payouts(@Query(new ZodPipe(z.object({ status: z.string().optional(), ...pg }))) q: any) { return this.admin.payouts(q); }
  @Post('payouts') payout(@CurrentUser() u: AuthUser, @Body(new ZodPipe(z.object({ storeId: z.string() }))) b: { storeId: string }, @Req() r: Request) { return this.admin.createPayout(u.id, b.storeId, ip(r)); }
  @Post('payouts/:id/paid') paid(@Param('id') id: string, @CurrentUser() u: AuthUser, @Body(new ZodPipe(z.object({ reference: z.string().min(2).max(100) }))) b: { reference: string }, @Req() r: Request) { return this.admin.markPayoutPaid(u.id, id, b.reference, ip(r)); }

  @Get('disputes') disputes(@Query(new ZodPipe(z.object({ status: z.string().optional(), ...pg }))) q: any) { return this.admin.disputes(q); }
  @Get('disputes/:id') dispute(@Param('id') id: string) { return this.admin.dispute(id); }
  @Post('disputes/:id/resolve')
  resolve(@Param('id') id: string, @CurrentUser() u: AuthUser, @Req() r: Request, @Body(new ZodPipe(z.object({ resolution: z.string().min(5).max(2000), outcome: z.enum(['COMPLETED', 'CANCELLED']), depositDeduction: z.number().min(0).optional(), refundAmount: z.number().min(0).optional() }))) b: any) {
    return this.admin.resolveDispute(u.id, id, b, ip(r));
  }

  @Get('contract-templates') templates(@Query('language') language?: string) { return this.admin.templates(language); }
  @Post('contract-templates') createTemplate(@CurrentUser() u: AuthUser, @Req() r: Request, @Body(new ZodPipe(z.object({ language: z.enum(['en', 'ar']), bodyHtml: z.string().min(100).max(200_000), governingLaw: z.string().max(60).optional() }))) b: any) { return this.admin.createTemplate(u.id, b.language, b.bodyHtml, b.governingLaw, ip(r)); }
  @Post('contract-templates/:id/activate') activate(@Param('id') id: string, @CurrentUser() u: AuthUser, @Req() r: Request) { return this.admin.activateTemplate(u.id, id, ip(r)); }

  @Get('settings') settings() { return this.admin.settings(); }
  @Get('areas') areas() { return this.admin.areas(); }
  @Post('areas') createArea(@CurrentUser() u: AuthUser, @Req() r: Request, @Body(new ZodPipe(areaSchema)) b: any) { return this.admin.saveArea(u.id, null, b, ip(r)); }
  @Put('areas/:id') updateArea(@Param('id') id: string, @CurrentUser() u: AuthUser, @Req() r: Request, @Body(new ZodPipe(areaSchema)) b: any) { return this.admin.saveArea(u.id, id, b, ip(r)); }
  @Delete('areas/:id') deleteArea(@Param('id') id: string, @CurrentUser() u: AuthUser, @Req() r: Request) { return this.admin.deleteArea(u.id, id, ip(r)); }

  @Get('audit') audit(@Query(new ZodPipe(z.object({ entity: z.string().optional(), actorId: z.string().optional(), ...pg }))) q: any) { return this.admin.auditLog(q); }
  @Get('reports') reports(@Query('status') status?: string) { return this.admin.reports({ status }); }
  @Post('reports/:id/resolve') resolveReport(@Param('id') id: string, @CurrentUser() u: AuthUser, @Req() r: Request) { return this.admin.resolveReport(u.id, id, ip(r)); }
}
