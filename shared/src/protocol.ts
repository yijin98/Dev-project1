import type { BidValue, GameEvent, PlayerViewState } from './game.js';

export interface RoomPlayerInfo {
  playerId: string;
  nickname: string;
  seat: number;
  ready: boolean;
  connected: boolean;
  isBot: boolean;
}

export interface RoomStateInfo {
  roomCode: string;
  players: RoomPlayerInfo[];
  hostId: string | null;
  started: boolean;
}

export interface Ack<T = Record<string, never>> {
  ok: boolean;
  error?: string;
  data?: T;
}

export interface HelloResponse {
  sessionToken: string;
  playerId: string;
  /** non-null when the player can rejoin a game in progress */
  rejoinRoomCode: string | null;
}

export interface ClientToServerEvents {
  'session:hello': (
    p: { nickname: string; sessionToken?: string },
    ack: (r: HelloResponse) => void,
  ) => void;
  'room:create': (ack: (r: Ack<{ roomCode: string }>) => void) => void;
  'room:join': (p: { roomCode: string }, ack: (r: Ack<{ roomCode: string }>) => void) => void;
  'room:leave': () => void;
  'room:ready': (p: { ready: boolean }) => void;
  'room:addBot': () => void;
  'room:start': (ack: (r: Ack) => void) => void;
  'room:playAgain': () => void;
  'match:join': () => void;
  'match:leave': () => void;
  'game:bid': (p: { value: BidValue }, ack: (r: Ack) => void) => void;
  'game:counterKick': (p: { targetSeat: number; counter: boolean }, ack: (r: Ack) => void) => void;
  'game:play': (p: { cardIds: number[] }, ack: (r: Ack) => void) => void;
  'game:pass': (ack: (r: Ack) => void) => void;
  'game:syncRequest': () => void;
}

export interface ServerToClientEvents {
  'room:state': (room: RoomStateInfo) => void;
  'room:closed': (p: { reason: string }) => void;
  'match:status': (p: { queued: number; position: number }) => void;
  /**
   * Authoritative redacted snapshot, pushed after every state change and on
   * sync requests. The client hard-resets its store from this — events below
   * only drive animations and banners, never state.
   */
  'game:view': (view: PlayerViewState) => void;
  'game:events': (p: { events: GameEvent[]; stateVersion: number }) => void;
  'game:turn': (p: { seat: number; deadline: number }) => void;
  'player:connection': (p: { seat: number; status: 'connected' | 'reconnecting' | 'bot' }) => void;
  'error:msg': (p: { code: string; message: string }) => void;
}
