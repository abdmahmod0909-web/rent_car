import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { z } from 'zod';
import {
  loginSchema, otpRequestSchema, otpVerifySchema, refreshSchema, registerSchema,
  type LoginInput, type RegisterInput,
} from '@rentgo/shared';
import { Public } from '../../common/decorators';
import { ZodPipe } from '../../common/pipes/zod.pipe';
import { AuthService, ClientMeta } from './auth.service';

const emailSchema = z.object({ email: z.string().trim().email().max(200) });
const emailCodeSchema = emailSchema.extend({ code: z.string().regex(/^\d{6}$/) });
const resetSchema = emailCodeSchema.extend({ password: z.string().min(8).max(128) });
const strict = { default: { limit: 10, ttl: 60_000 } };
const meta = (req: Request): ClientMeta => ({ ip: req.ip, userAgent: req.headers['user-agent'] });

@Public()
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Throttle(strict) @Post('register')
  register(@Body(new ZodPipe(registerSchema)) body: RegisterInput, @Req() req: Request) {
    return this.auth.register(body, meta(req));
  }

  @Throttle(strict) @HttpCode(200) @Post('login')
  login(@Body(new ZodPipe(loginSchema)) body: LoginInput, @Req() req: Request) {
    return this.auth.login(body, meta(req));
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } }) @HttpCode(200) @Post('otp/request')
  otpRequest(@Body(new ZodPipe(otpRequestSchema)) body: { phone: string }) {
    return this.auth.requestOtp(body.phone);
  }

  @Throttle(strict) @HttpCode(200) @Post('otp/verify')
  otpVerify(@Body(new ZodPipe(otpVerifySchema)) body: { phone: string; code: string }, @Req() req: Request) {
    return this.auth.verifyOtp(body.phone, body.code, meta(req));
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } }) @HttpCode(200) @Post('email-code/request')
  emailCode(@Body(new ZodPipe(emailSchema)) body: { email: string }) {
    return this.auth.requestLoginCode(body.email);
  }

  @Throttle(strict) @HttpCode(200) @Post('email-code/verify')
  emailLogin(@Body(new ZodPipe(emailCodeSchema)) body: { email: string; code: string }, @Req() req: Request) {
    return this.auth.loginWithCode(body.email, body.code, meta(req));
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } }) @HttpCode(200) @Post('password/forgot')
  forgot(@Body(new ZodPipe(emailSchema)) body: { email: string }) {
    return this.auth.requestPasswordReset(body.email);
  }

  @Throttle(strict) @HttpCode(200) @Post('password/reset')
  reset(@Body(new ZodPipe(resetSchema)) body: { email: string; code: string; password: string }, @Req() req: Request) {
    return this.auth.resetPassword(body.email, body.code, body.password, meta(req));
  }

  @Throttle(strict) @HttpCode(200) @Post('refresh')
  refresh(@Body(new ZodPipe(refreshSchema)) body: { refreshToken: string }, @Req() req: Request) {
    return this.auth.refresh(body.refreshToken, meta(req));
  }

  @HttpCode(200) @Post('logout')
  logout(@Body(new ZodPipe(refreshSchema)) body: { refreshToken: string }) {
    return this.auth.logout(body.refreshToken);
  }
}
