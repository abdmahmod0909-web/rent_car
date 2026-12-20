import { Body, Controller, Get, HttpCode, Patch, Post, Put, Req, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { MAX_UPLOAD_BYTES } from '../../common/storage/file-type';
import { z } from 'zod';
import { customerProfileSchema, type CustomerProfileInput } from '@rentgo/shared';
import { AuthUser, CurrentUser } from '../../common/decorators';
import { ZodPipe } from '../../common/pipes/zod.pipe';
import { AuthService } from '../auth/auth.service';
import { UsersService } from './users.service';

const basicsSchema = z.object({ fullName: z.string().min(2).max(100).optional(), locale: z.enum(['en', 'ar']).optional(),
  email: z.string().trim().toLowerCase().email().max(200).optional(),
  phone: z.string().transform((v) => v.replace(/[\s-]/g, '')).pipe(z.string().regex(/^\+?[0-9]{8,15}$/, 'Invalid phone number')).optional(),
});
const passwordSchema = z.object({ current: z.string().min(1).max(128), password: z.string().min(8).max(128) });
const codeSchema = z.object({ code: z.string().regex(/^\d{6}$/) });

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService, private readonly auth: AuthService) {}

  @Get('me')
  me(@CurrentUser() u: AuthUser) {
    return this.users.me(u.id);
  }

  @Patch('me')
  update(@CurrentUser() u: AuthUser, @Body(new ZodPipe(basicsSchema)) body: z.infer<typeof basicsSchema>) {
    return this.users.updateBasics(u.id, body);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } }) @HttpCode(200) @Post('me/email/request-code')
  emailCode(@CurrentUser() u: AuthUser) { return this.auth.requestEmailVerification(u.id); }

  @Throttle({ default: { limit: 10, ttl: 60_000 } }) @HttpCode(200) @Post('me/email/verify')
  verifyEmail(@CurrentUser() u: AuthUser, @Body(new ZodPipe(codeSchema)) body: { code: string }) { return this.auth.verifyEmail(u.id, body.code); }

  @Throttle({ default: { limit: 10, ttl: 60_000 } }) @HttpCode(200) @Post('me/password')
  password(@CurrentUser() u: AuthUser, @Body(new ZodPipe(passwordSchema)) body: { current: string; password: string }, @Req() req: Request) {
    return this.auth.changePassword(u.id, body.current, body.password, { ip: req.ip, userAgent: req.headers['user-agent'] });
  }

  @Put('me/profile')
  profile(@CurrentUser() u: AuthUser, @Body(new ZodPipe(customerProfileSchema)) body: CustomerProfileInput) {
    return this.users.upsertProfile(u.id, body);
  }

  @Post('me/profile/id-document') @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } }))
  idDoc(@CurrentUser() u: AuthUser, @UploadedFile() f: Express.Multer.File) { return this.users.uploadDocument(u.id, 'id', f); }

  @Post('me/profile/license-document') @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } }))
  licenseDoc(@CurrentUser() u: AuthUser, @UploadedFile() f: Express.Multer.File) { return this.users.uploadDocument(u.id, 'license', f); }
}
