import { randomBytes } from 'node:crypto';

/**
 * Guest session registry: sessionToken -> player. This is the seam where a
 * real account system would plug in (see shared/src/identity.ts) — everything
 * else only sees playerId/nickname.
 */
export interface Session {
  token: string;
  playerId: string;
  nickname: string;
  roomCode: string | null;
  socketId: string | null;
}

export class SessionStore {
  private byToken = new Map<string, Session>();
  private byPlayerId = new Map<string, Session>();

  resolve(nickname: string, token?: string): Session {
    const clean = nickname.trim().slice(0, 12) || '无名玩家';
    if (token) {
      const existing = this.byToken.get(token);
      if (existing) {
        existing.nickname = clean;
        return existing;
      }
    }
    const session: Session = {
      token: randomBytes(16).toString('hex'),
      playerId: randomBytes(8).toString('hex'),
      nickname: clean,
      roomCode: null,
      socketId: null,
    };
    this.byToken.set(session.token, session);
    this.byPlayerId.set(session.playerId, session);
    return session;
  }

  byId(playerId: string): Session | undefined {
    return this.byPlayerId.get(playerId);
  }
}
