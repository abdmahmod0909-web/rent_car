import { Body, Controller, Get, Patch, Put } from '@nestjs/common';
import { z } from 'zod';
import { customerProfileSchema, type CustomerProfileInput } from '@rentgo/shared';
import { AuthUser, CurrentUser } from '../../common/decorators';
import { ZodPipe } from '../../common/pipes/zod.pipe';
import { UsersService } from './users.service';

const basicsSchema = z.object({ fullName: z.string().min(2).max(100).optional(), locale: z.enum(['en', 'ar']).optional() });

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  me(@CurrentUser() u: AuthUser) {
    return this.users.me(u.id);
  }

  @Patch('me')
  update(@CurrentUser() u: AuthUser, @Body(new ZodPipe(basicsSchema)) body: z.infer<typeof basicsSchema>) {
    return this.users.updateBasics(u.id, body);
  }

  @Put('me/profile')
  profile(@CurrentUser() u: AuthUser, @Body(new ZodPipe(customerProfileSchema)) body: CustomerProfileInput) {
    return this.users.upsertProfile(u.id, body);
  }
}
