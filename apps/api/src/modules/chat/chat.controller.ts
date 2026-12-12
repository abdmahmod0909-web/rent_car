import { Body, Controller, Delete, Get, Param, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import {
  createConversationSchema, createOfferSchema, offerRequestSchema, reportSchema, sendMessageSchema,
  type CreateConversationInput, type CreateOfferInput,
} from '@rentgo/shared';
import { AuthUser, CurrentUser, Roles } from '../../common/decorators';
import { ZodPipe } from '../../common/pipes/zod.pipe';
import { MAX_UPLOAD_BYTES } from '../../common/storage/file-type';
import { ChatService } from './chat.service';

@Controller()
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Post('conversations') open(@CurrentUser() u: AuthUser, @Body(new ZodPipe(createConversationSchema)) b: CreateConversationInput) { return this.chat.open(u, b); }
  @Get('conversations') list(@CurrentUser() u: AuthUser) { return this.chat.list(u); }
  @Get('conversations/:id/messages')
  messages(@Param('id') id: string, @CurrentUser() u: AuthUser, @Query('before') before?: string, @Query('limit') limit?: string) { return this.chat.messages(id, u.id, before, limit ? Number(limit) : 50); }

  @Throttle({ default: { limit: 60, ttl: 60_000 } }) @Post('conversations/:id/messages')
  send(@Param('id') id: string, @CurrentUser() u: AuthUser, @Body(new ZodPipe(sendMessageSchema)) b: { body: string }) { return this.chat.sendText(id, u.id, b.body); }

  @Post('conversations/:id/images') @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } }))
  image(@Param('id') id: string, @CurrentUser() u: AuthUser, @UploadedFile() f: Express.Multer.File) { return this.chat.sendImage(id, u.id, f); }

  @Post('conversations/:id/read') read(@Param('id') id: string, @CurrentUser() u: AuthUser) { return this.chat.markRead(id, u.id); }

  @Roles('CUSTOMER') @Post('conversations/:id/offer-requests')
  offerRequest(@Param('id') id: string, @CurrentUser() u: AuthUser, @Body(new ZodPipe(offerRequestSchema)) b: { carId: string; startAt: Date; endAt: Date; note?: string }) { return this.chat.sendOfferRequest(id, u.id, b); }

  @Roles('RENTAL_OWNER') @Post('conversations/:id/offers')
  offer(@Param('id') id: string, @CurrentUser() u: AuthUser, @Body(new ZodPipe(createOfferSchema)) b: CreateOfferInput) { return this.chat.createOffer(id, u.id, b); }

  @Roles('CUSTOMER') @Post('offers/:id/accept') accept(@Param('id') id: string, @CurrentUser() u: AuthUser) { return this.chat.respondToOffer(id, u.id, true); }
  @Roles('CUSTOMER') @Post('offers/:id/decline') decline(@Param('id') id: string, @CurrentUser() u: AuthUser) { return this.chat.respondToOffer(id, u.id, false); }

  @Post('users/:id/block') block(@Param('id') id: string, @CurrentUser() u: AuthUser, @Body() b: { reason?: string }) { return this.chat.block(u.id, id, b?.reason); }
  @Delete('users/:id/block') unblock(@Param('id') id: string, @CurrentUser() u: AuthUser) { return this.chat.unblock(u.id, id); }
  @Post('users/:id/report') report(@Param('id') id: string, @CurrentUser() u: AuthUser, @Body(new ZodPipe(reportSchema)) b: z.infer<typeof reportSchema>) { return this.chat.report(u.id, id, b.reason, b.conversationId); }
}
