/**
 * Player identity abstraction. The current implementation only knows guests
 * (nickname + locally persisted session token). A future account system can
 * implement `IdentityService` with real authentication without touching the
 * rest of the codebase.
 */
export interface PlayerIdentity {
  id: string;
  nickname: string;
  isGuest: boolean;
}

export interface IdentityService {
  /** Resolve or create an identity from a session token / nickname pair. */
  resolve(nickname: string, sessionToken?: string): Promise<{ identity: PlayerIdentity; sessionToken: string }>;
}
