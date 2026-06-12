import type { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@ddz/shared';
import type { RoomManager } from './RoomManager.js';
import type { Session, SessionStore } from './sessions.js';

/** FIFO quick-match queue: pops 3 players into a fresh room and auto-starts. */
export class Matchmaker {
  private queue: { playerId: string; socketId: string }[] = [];

  constructor(
    private io: Server<ClientToServerEvents, ServerToClientEvents>,
    private rooms: RoomManager,
    private sessions: SessionStore,
  ) {}

  join(session: Session, socketId: string): void {
    if (this.queue.some((q) => q.playerId === session.playerId)) return;
    this.queue.push({ playerId: session.playerId, socketId });
    this.broadcastStatus();
    this.tryMatch();
  }

  leave(playerId: string): void {
    this.queue = this.queue.filter((q) => q.playerId !== playerId);
    this.broadcastStatus();
  }

  private broadcastStatus(): void {
    this.queue.forEach((q, i) => {
      this.io.to(q.socketId).emit('match:status', { queued: this.queue.length, position: i + 1 });
    });
  }

  private tryMatch(): void {
    while (this.queue.length >= 3) {
      const trio = this.queue.splice(0, 3);
      const room = this.rooms.create();
      for (const { playerId, socketId } of trio) {
        const session = this.sessions.byId(playerId);
        const socket = this.io.sockets.sockets.get(socketId);
        if (session && socket) {
          socket.join(room.code);
          room.addPlayer(session, socketId);
          room.setReady(playerId, true);
        }
      }
    }
    this.broadcastStatus();
  }
}
