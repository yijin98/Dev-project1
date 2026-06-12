import type { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@ddz/shared';
import { GameRoom } from './GameRoom.js';

/** Unambiguous room-code alphabet (no 0/O/1/I). */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class RoomManager {
  private rooms = new Map<string, GameRoom>();

  constructor(private io: Server<ClientToServerEvents, ServerToClientEvents>) {}

  create(): GameRoom {
    let code: string;
    do {
      code = Array.from({ length: 6 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');
    } while (this.rooms.has(code));
    const room = new GameRoom(code, this.io, (c) => this.rooms.delete(c));
    this.rooms.set(code, room);
    return room;
  }

  get(code: string): GameRoom | undefined {
    return this.rooms.get(code.toUpperCase());
  }
}
