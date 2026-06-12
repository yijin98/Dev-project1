import { io, Socket } from 'socket.io-client';
import type {
  Ack,
  BidValue,
  ClientToServerEvents,
  HelloResponse,
  ServerToClientEvents,
} from '@ddz/shared';
import { useGameStore } from '../store/gameStore';
import { usePlayerStore } from '../store/playerStore';
import type { GameController } from './controllerTypes';

type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export class OnlineController implements GameController {
  private socket: AppSocket | null = null;

  async connect(): Promise<HelloResponse> {
    if (!this.socket) {
      this.socket = io({ transports: ['websocket', 'polling'] });
      this.registerHandlers(this.socket);
    }
    const socket = this.socket;
    if (!socket.connected) {
      await new Promise<void>((resolve, reject) => {
        socket.once('connect', () => resolve());
        socket.once('connect_error', (e) => reject(e));
      });
    }
    return this.hello();
  }

  private hello(): Promise<HelloResponse> {
    const { nickname, sessionToken, setSessionToken } = usePlayerStore.getState();
    return new Promise((resolve) => {
      this.socket!.emit(
        'session:hello',
        { nickname: nickname || '无名玩家', sessionToken: sessionToken ?? undefined },
        (r) => {
          setSessionToken(r.sessionToken);
          useGameStore.getState().setMyPlayerId(r.playerId);
          resolve(r);
        },
      );
    });
  }

  private registerHandlers(socket: AppSocket): void {
    const store = () => useGameStore.getState();

    socket.io.on('reconnect', () => {
      // re-identify; the server re-attaches us to any room in progress
      void this.hello();
    });

    socket.on('room:state', (room) => {
      const s = store();
      s.setMode('online');
      s.setRoom(room);
      const meta: Record<number, Parameters<typeof s.setSeatMeta>[0][number]> = {};
      for (const p of room.players) {
        if (p.seat >= 0) {
          meta[p.seat] = {
            nickname: p.nickname,
            isBot: p.isBot,
            connection: p.isBot ? 'bot' : p.connected ? 'connected' : 'reconnecting',
          };
        }
      }
      s.setSeatMeta(meta);
      if (!room.started && s.screen !== 'room') s.setScreen('room');
    });

    socket.on('room:closed', ({ reason }) => {
      store().showToast(reason);
      store().resetGame();
      store().setScreen('home');
    });

    socket.on('match:status', (m) => store().setMatchStatus(m));

    socket.on('game:update', ({ view, events }) => {
      store().applyUpdate(view, events);
    });

    socket.on('game:turn', ({ seat, deadline }) => {
      store().setDeadline({ seat, at: deadline });
    });

    socket.on('player:connection', ({ seat, status }) => {
      store().setConnection(seat, status);
    });

    socket.on('error:msg', ({ message }) => store().showToast(message));
  }

  private ack(label: string): (r: Ack<unknown>) => void {
    return (r) => {
      if (!r.ok) useGameStore.getState().showToast(r.error ?? `${label}失败`);
    };
  }

  async createRoom(): Promise<void> {
    await this.connect();
    this.socket!.emit('room:create', this.ack('创建房间'));
  }

  async joinRoom(roomCode: string): Promise<void> {
    await this.connect();
    this.socket!.emit('room:join', { roomCode: roomCode.toUpperCase() }, this.ack('加入房间'));
  }

  async quickMatch(): Promise<void> {
    await this.connect();
    useGameStore.getState().setMode('online');
    this.socket!.emit('match:join');
  }

  cancelMatch(): void {
    this.socket?.emit('match:leave');
    useGameStore.getState().setMatchStatus(null);
  }

  setReady(ready: boolean): void {
    this.socket?.emit('room:ready', { ready });
  }

  addBot(): void {
    this.socket?.emit('room:addBot');
  }

  startGame(): void {
    this.socket?.emit('room:start', this.ack('开始游戏'));
  }

  bid(value: BidValue): void {
    this.socket?.emit('game:bid', { value }, this.ack('叫分'));
  }

  counterKick(targetSeat: number, counter: boolean): void {
    this.socket?.emit('game:counterKick', { targetSeat, counter }, this.ack('反踹'));
  }

  play(cardIds: number[]): void {
    this.socket?.emit('game:play', { cardIds }, (r) => {
      if (!r.ok) {
        useGameStore.getState().showToast(r.error ?? '出牌无效');
      } else {
        useGameStore.getState().clearSelected();
      }
    });
  }

  pass(): void {
    this.socket?.emit('game:pass', this.ack('过牌'));
    useGameStore.getState().clearSelected();
  }

  playAgain(): void {
    this.socket?.emit('room:playAgain');
  }

  requestSync(): void {
    this.socket?.emit('game:syncRequest');
  }

  leave(): void {
    this.socket?.emit('room:leave');
    const store = useGameStore.getState();
    store.resetGame();
    store.setScreen('home');
  }
}

export const online = new OnlineController();
