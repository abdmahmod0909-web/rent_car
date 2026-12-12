import { Injectable } from '@nestjs/common';

/** In-memory presence (single API instance). For several instances use the Socket.IO Redis adapter and Redis sets. */
@Injectable()
export class PresenceService {
  private readonly sockets = new Map<string, Set<string>>();
  add(userId: string, socketId: string) {
    (this.sockets.get(userId) ?? this.sockets.set(userId, new Set()).get(userId)!).add(socketId);
  }
  remove(userId: string, socketId: string) {
    const s = this.sockets.get(userId);
    s?.delete(socketId);
    if (s && !s.size) this.sockets.delete(userId);
  }
  isOnline(userId: string) {
    return (this.sockets.get(userId)?.size ?? 0) > 0;
  }
}
