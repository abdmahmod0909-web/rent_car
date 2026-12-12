import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OnEvent } from '@nestjs/event-emitter';
import { JwtService } from '@nestjs/jwt';
import { ConnectedSocket, MessageBody, OnGatewayConnection, OnGatewayDisconnect, SubscribeMessage, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { z } from 'zod';
import { sendMessageSchema } from '@rentgo/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CHAT_EVENT, ChatEvent, ChatService } from './chat.service';
import { PresenceService } from './presence.service';

const typingSchema = z.object({ conversationId: z.string(), typing: z.boolean() });
const sendSchema = sendMessageSchema.extend({ conversationId: z.string() });
const readSchema = z.object({ conversationId: z.string() });

/**
 * Real-time layer. Auth: the client connects with `io(url, { auth: { token: <access JWT> } })`.
 * Every user joins the private room `user:<id>`; the server pushes message:new, message:read, typing,
 * offer:updated and notification:new there. Business rules live in ChatService, the gateway only transports.
 */
@WebSocketGateway({ cors: { origin: true, credentials: true } })
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server!: Server;
  private readonly log = new Logger(ChatGateway.name);

  constructor(
    private readonly jwt: JwtService, private readonly config: ConfigService, private readonly prisma: PrismaService,
    private readonly chat: ChatService, private readonly presence: PresenceService,
  ) {}

  async handleConnection(client: Socket) {
    try {
      const token = (client.handshake.auth?.token as string | undefined) ?? (client.handshake.headers.authorization ?? '').replace(/^Bearer /, '');
      const payload = await this.jwt.verifyAsync<{ sub: string }>(token, { secret: this.config.getOrThrow('JWT_SECRET') });
      const user = await this.prisma.user.findUnique({ where: { id: payload.sub }, select: { id: true, status: true } });
      if (!user || user.status === 'BLOCKED') throw new Error('blocked');
      client.data.userId = user.id;
      this.presence.add(user.id, client.id);
      await client.join(`user:${user.id}`);
    } catch {
      client.emit('error', { message: 'unauthorized' });
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    if (client.data.userId) this.presence.remove(client.data.userId, client.id);
  }

  @SubscribeMessage('message:send')
  async send(@ConnectedSocket() c: Socket, @MessageBody() raw: unknown) {
    return this.safe(async () => {
      const b = sendSchema.parse(raw);
      return { ok: true, message: await this.chat.sendText(b.conversationId, c.data.userId, b.body) };
    });
  }

  @SubscribeMessage('message:read')
  async read(@ConnectedSocket() c: Socket, @MessageBody() raw: unknown) {
    return this.safe(async () => ({ ok: true, ...(await this.chat.markRead(readSchema.parse(raw).conversationId, c.data.userId)) }));
  }

  @SubscribeMessage('typing')
  async typing(@ConnectedSocket() c: Socket, @MessageBody() raw: unknown) {
    return this.safe(async () => {
      const b = typingSchema.parse(raw);
      const { otherId } = await this.chat.access(b.conversationId, c.data.userId);
      this.chat.typing(b.conversationId, c.data.userId, otherId, b.typing);
      return { ok: true };
    });
  }

  private async safe<T>(fn: () => Promise<T>) {
    try {
      return await fn();
    } catch (e) {
      const msg = e instanceof z.ZodError ? 'Invalid payload' : (e as Error).message;
      return { ok: false, error: msg };
    }
  }

  @OnEvent(CHAT_EVENT)
  relay(ev: ChatEvent) {
    for (const id of new Set(ev.userIds)) this.server?.to(`user:${id}`).emit(ev.name, ev.payload);
  }

  @OnEvent('notification.created')
  notification(ev: { userId: string; notification: unknown }) {
    this.server?.to(`user:${ev.userId}`).emit('notification:new', ev.notification);
  }
}
