import type { Server } from 'socket.io';
import {
  ClientToServerEvents,
  GameAction,
  GameEvent,
  GameState,
  RoomStateInfo,
  ServerToClientEvents,
  applyAction,
  bidOptions,
  createGame,
  decideAction,
  getVisibleState,
} from '@ddz/shared';
import type { Session } from './sessions.js';

type IO = Server<ClientToServerEvents, ServerToClientEvents>;

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
/** A GameAction sent by a client; the server stamps the seat itself. */
export type SeatlessAction = DistributiveOmit<GameAction, 'seat'>;

const TURN_MS = 30_000;
const RECONNECT_GRACE_MS = 15_000;
const BOT_DELAY_MS = () => 850 + Math.random() * 900;

const BOT_NAMES = ['机器人·旺财', '机器人·小翠', '机器人·铁蛋'];

interface Seat {
  playerId: string;
  nickname: string;
  isBot: boolean;
  ready: boolean;
  connected: boolean;
  socketId: string | null;
  /** human seat currently driven by the AI after a disconnect */
  botControlled: boolean;
  rematchVote: boolean;
}

export class GameRoom {
  readonly seats: (Seat | null)[] = [null, null, null];
  state: GameState | null = null;
  started = false;
  hostId: string | null = null;
  private turnTimer: ReturnType<typeof setTimeout> | null = null;
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private graceTimers = new Map<number, ReturnType<typeof setTimeout>>();
  private botSeq = 0;

  constructor(
    readonly code: string,
    private io: IO,
    private onEmpty: (code: string) => void,
  ) {}

  // ---------- lobby ----------

  get humanSeats(): Seat[] {
    return this.seats.filter((s): s is Seat => s !== null && !s.isBot);
  }

  roomInfo(): RoomStateInfo {
    return {
      roomCode: this.code,
      hostId: this.hostId,
      started: this.started,
      players: this.seats.flatMap((s, seat) =>
        s
          ? [{
              playerId: s.playerId,
              nickname: s.nickname,
              seat,
              ready: s.ready,
              connected: s.connected,
              isBot: s.isBot,
            }]
          : [],
      ),
    };
  }

  broadcastRoom(): void {
    this.io.to(this.code).emit('room:state', this.roomInfo());
  }

  addPlayer(session: Session, socketId: string): string | null {
    if (this.seatOf(session.playerId) !== -1) {
      this.attach(session, socketId);
      return null;
    }
    if (this.started) return '游戏已开始，无法加入';
    const free = this.seats.findIndex((s) => s === null);
    if (free === -1) return '房间已满';
    this.seats[free] = {
      playerId: session.playerId,
      nickname: session.nickname,
      isBot: false,
      ready: false,
      connected: true,
      socketId,
      botControlled: false,
      rematchVote: false,
    };
    if (!this.hostId) this.hostId = session.playerId;
    session.roomCode = this.code;
    this.broadcastRoom();
    return null;
  }

  addBot(requesterId: string): void {
    if (requesterId !== this.hostId || this.started) return;
    const free = this.seats.findIndex((s) => s === null);
    if (free === -1) return;
    this.seats[free] = {
      playerId: `bot-${this.code}-${this.botSeq++}`,
      nickname: BOT_NAMES[free % BOT_NAMES.length]!,
      isBot: true,
      ready: true,
      connected: true,
      socketId: null,
      botControlled: false,
      rematchVote: true,
    };
    this.broadcastRoom();
    this.maybeAutoStart();
  }

  setReady(playerId: string, ready: boolean): void {
    const seat = this.seatOf(playerId);
    if (seat === -1 || this.started) return;
    this.seats[seat]!.ready = ready;
    this.broadcastRoom();
    this.maybeAutoStart();
  }

  private maybeAutoStart(): void {
    if (this.started) return;
    const full = this.seats.every((s) => s !== null);
    const allReady = this.seats.every((s) => s === null || s.ready);
    if (full && allReady) this.startGame();
  }

  tryStart(requesterId: string): string | null {
    if (requesterId !== this.hostId) return '只有房主可以开始游戏';
    if (this.started) return '游戏已开始';
    if (!this.seats.every((s) => s !== null)) return '人数不足，可添加机器人补位';
    if (!this.seats.every((s) => s!.ready)) return '还有玩家未准备';
    this.startGame();
    return null;
  }

  startGame(): void {
    this.started = true;
    for (const s of this.seats) {
      if (s) s.rematchVote = s.isBot;
    }
    this.state = createGame({});
    this.broadcastRoom();
    this.afterChange([]);
  }

  // ---------- game flow ----------

  seatOf(playerId: string): number {
    return this.seats.findIndex((s) => s?.playerId === playerId);
  }

  handleAction(playerId: string, action: SeatlessAction): string | null {
    const seat = this.seatOf(playerId);
    if (seat === -1 || !this.state) return '不在对局中';
    const s = this.seats[seat]!;
    if (s.botControlled) return '当前由托管中';
    try {
      const result = applyAction(this.state, { ...action, seat } as GameAction);
      this.state = result.state;
      this.afterChange(result.events);
      return null;
    } catch (err) {
      return (err as Error).message;
    }
  }

  private afterChange(events: GameEvent[]): void {
    this.clearTurnTimers();
    this.broadcastGame(events);
    const state = this.state;
    if (!state) return;
    if (state.phase === 'ended') return;

    const actorSeat = state.currentSeat;
    const actor = this.seats[actorSeat];
    if (!actor) return;

    // disconnected humans keep their normal turn timer during the reconnect
    // grace window; the bot only plays for them once botControlled is set
    if (actor.isBot || actor.botControlled) {
      this.botTimer = setTimeout(() => this.runBot(actorSeat), BOT_DELAY_MS());
    } else {
      const deadline = Date.now() + TURN_MS;
      this.io.to(this.code).emit('game:turn', { seat: actorSeat, deadline });
      this.turnTimer = setTimeout(() => this.autoAct(actorSeat), TURN_MS);
    }
  }

  private runBot(seat: number): void {
    const state = this.state;
    if (!state || state.phase === 'ended' || state.currentSeat !== seat) return;
    const occupant = this.seats[seat];
    // a returning human regains control before the bot fires
    if (occupant && !occupant.isBot && !occupant.botControlled && occupant.connected) return;
    try {
      const action = decideAction(getVisibleState(state, seat));
      const result = applyAction(state, action);
      this.state = result.state;
      this.afterChange(result.events);
    } catch (err) {
      console.error(`bot action failed in room ${this.code}:`, err);
    }
  }

  /** Turn-timer expiry for a human: pass when possible, otherwise minimal play. */
  private autoAct(seat: number): void {
    const state = this.state;
    if (!state || state.phase === 'ended' || state.currentSeat !== seat) return;
    let action: GameAction;
    if (state.phase === 'bidding') {
      action = { type: 'bid', seat, value: bidOptions(state, seat).includes('pass') ? 'pass' : 'half' };
    } else if (state.phase === 'counterKick') {
      action = { type: 'counterKick', seat, targetSeat: state.counterKickQueue[0]!, counter: false };
    } else if (state.lastPlay && state.lastPlay.seat !== seat) {
      action = { type: 'pass', seat };
    } else {
      const hand = state.players[seat]!.hand;
      const smallest = hand[hand.length - 1]!; // hands are sorted descending
      action = { type: 'play', seat, cardIds: [smallest.id] };
    }
    try {
      const result = applyAction(state, action);
      this.state = result.state;
      this.afterChange(result.events);
    } catch (err) {
      console.error(`auto action failed in room ${this.code}:`, err);
    }
  }

  private broadcastGame(events: GameEvent[]): void {
    if (!this.state) return;
    for (let seat = 0; seat < 3; seat++) {
      const s = this.seats[seat];
      if (s?.socketId && !s.isBot) {
        this.io.to(s.socketId).emit('game:update', {
          view: getVisibleState(this.state, seat),
          events,
        });
      }
    }
  }

  private syncTo(seat: number): void {
    const s = this.seats[seat];
    if (this.state && s?.socketId) {
      this.io.to(s.socketId).emit('game:update', { view: getVisibleState(this.state, seat), events: [] });
      if (this.state.phase !== 'ended') {
        const actor = this.seats[this.state.currentSeat];
        if (actor && !actor.isBot && !actor.botControlled) {
          // best-effort deadline refresh; cosmetic only
          this.io.to(s.socketId).emit('game:turn', { seat: this.state.currentSeat, deadline: Date.now() + TURN_MS });
        }
      }
    }
  }

  requestSync(playerId: string): void {
    const seat = this.seatOf(playerId);
    if (seat !== -1) this.syncTo(seat);
  }

  // ---------- connection lifecycle ----------

  attach(session: Session, socketId: string): void {
    const seat = this.seatOf(session.playerId);
    if (seat === -1) return;
    const s = this.seats[seat]!;
    s.socketId = socketId;
    s.connected = true;
    const grace = this.graceTimers.get(seat);
    if (grace) {
      clearTimeout(grace);
      this.graceTimers.delete(seat);
    }
    if (s.botControlled) {
      s.botControlled = false;
      this.io.to(this.code).emit('player:connection', { seat, status: 'connected' });
    }
    this.broadcastRoom();
    if (this.started) this.syncTo(seat);
  }

  onDisconnect(playerId: string): void {
    const seat = this.seatOf(playerId);
    if (seat === -1) return;
    const s = this.seats[seat]!;
    s.connected = false;
    s.socketId = null;

    if (!this.started) {
      this.removePlayer(playerId);
      return;
    }
    this.io.to(this.code).emit('player:connection', { seat, status: 'reconnecting' });
    this.broadcastRoom();
    const grace = setTimeout(() => {
      const cur = this.seats[seat];
      if (!cur || cur.connected) return;
      cur.botControlled = true;
      this.io.to(this.code).emit('player:connection', { seat, status: 'bot' });
      // if the game is stalled on them, the bot takes the turn now
      if (this.state && this.state.phase !== 'ended' && this.state.currentSeat === seat) {
        this.clearTurnTimers();
        this.botTimer = setTimeout(() => this.runBot(seat), BOT_DELAY_MS());
      }
    }, RECONNECT_GRACE_MS);
    this.graceTimers.set(seat, grace);
  }

  removePlayer(playerId: string): void {
    const seat = this.seatOf(playerId);
    if (seat === -1) return;
    this.seats[seat] = null;
    if (this.hostId === playerId) {
      this.hostId = this.humanSeats[0]?.playerId ?? null;
    }
    // leaving mid-game ends the table for everyone; leaving after the end
    // (or from the lobby) just frees the seat
    if (this.started && this.state && this.state.phase !== 'ended') {
      this.io.to(this.code).emit('room:closed', { reason: '有玩家退出，对局已结束' });
      this.dissolve();
      return;
    }
    if (this.started && this.state?.phase === 'ended') {
      this.started = false;
      this.state = null;
      for (const s of this.seats) {
        if (s) {
          s.ready = s.isBot;
          s.rematchVote = s.isBot;
        }
      }
    }
    if (this.humanSeats.length === 0) {
      this.dissolve();
      return;
    }
    this.broadcastRoom();
  }

  voteRematch(playerId: string): void {
    const seat = this.seatOf(playerId);
    if (seat === -1 || !this.state || this.state.phase !== 'ended') return;
    this.seats[seat]!.rematchVote = true;
    if (this.seats.every((s) => s === null || s.rematchVote || !s.connected)) {
      this.startGame();
    } else {
      this.broadcastRoom();
    }
  }

  private clearTurnTimers(): void {
    if (this.turnTimer) clearTimeout(this.turnTimer);
    if (this.botTimer) clearTimeout(this.botTimer);
    this.turnTimer = null;
    this.botTimer = null;
  }

  dissolve(): void {
    this.clearTurnTimers();
    for (const t of this.graceTimers.values()) clearTimeout(t);
    this.graceTimers.clear();
    this.onEmpty(this.code);
  }
}
