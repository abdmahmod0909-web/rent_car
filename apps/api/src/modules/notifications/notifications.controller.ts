import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { AuthUser, CurrentUser } from '../../common/decorators';
import { ZodPipe } from '../../common/pipes/zod.pipe';
import { NotificationsService } from './notifications.service';

const deviceSchema = z.object({ token: z.string().min(10).max(4096), platform: z.enum(['ANDROID', 'IOS', 'WEB']) });

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly n: NotificationsService) {}

  @Get() list(@CurrentUser() u: AuthUser) { return this.n.list(u.id); }
  @Get('unread-count') async unread(@CurrentUser() u: AuthUser) { return { count: await this.n.unreadCount(u.id) }; }
  @Post('read-all') readAll(@CurrentUser() u: AuthUser) { return this.n.markAllRead(u.id); }
  @Post(':id/read') read(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.n.markRead(u.id, id); }
  @Post('devices') register(@CurrentUser() u: AuthUser, @Body(new ZodPipe(deviceSchema)) b: z.infer<typeof deviceSchema>) { return this.n.registerDevice(u.id, b.token, b.platform); }
  @Delete('devices/:token') unregister(@CurrentUser() u: AuthUser, @Param('token') token: string) { return this.n.unregisterDevice(u.id, token); }
}
