import {
  BidValue,
  GameAction,
  GameState,
  applyAction,
  createGame,
  decideAction,
  getVisibleState,
} from '@ddz/shared';
import { useGameStore } from '../store/gameStore';
import { usePlayerStore } from '../store/playerStore';
import type { GameController } from './controllerTypes';

const BOT_NAMES = ['电脑·小豆', '电脑·大壮'];

export class SinglePlayerController implements GameController {
  readonly humanSeat = 0;
  private state: GameState | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  start(): void {
    const store = useGameStore.getState();
    store.setMode('single');
    store.setSeatMeta({
      0: {
        nickname: usePlayerStore.getState().nickname || '我',
        isBot: false,
        connection: 'connected',
      },
      1: { nickname: BOT_NAMES[0]!, isBot: true, connection: 'bot' },
      2: { nickname: BOT_NAMES[1]!, isBot: true, connection: 'bot' },
    });
    this.newDeal();
  }

  private newDeal(): void {
    this.state = createGame({});
    this.push([]);
    this.scheduleBot();
  }

  private push(events: Parameters<ReturnType<typeof useGameStore.getState>['applyUpdate']>[1]): void {
    if (!this.state) return;
    useGameStore.getState().applyUpdate(getVisibleState(this.state, this.humanSeat), events);
  }

  private act(action: GameAction): void {
    if (!this.state || this.state.phase === 'ended') return;
    try {
      const { state, events } = applyAction(this.state, action);
      this.state = state;
      this.push(events);
      this.scheduleBot();
    } catch (err) {
      useGameStore.getState().showToast((err as Error).message);
    }
  }

  private scheduleBot(): void {
    if (this.timer) clearTimeout(this.timer);
    const s = this.state;
    if (!s || s.phase === 'ended' || s.currentSeat === this.humanSeat) return;
    const actor = s.currentSeat;
    this.timer = setTimeout(() => {
      if (!this.state || this.state.currentSeat !== actor || this.state.phase === 'ended') return;
      this.act(decideAction(getVisibleState(this.state, actor)));
    }, 750 + Math.random() * 900);
  }

  bid(value: BidValue): void {
    this.act({ type: 'bid', seat: this.humanSeat, value });
  }

  counterKick(targetSeat: number, counter: boolean): void {
    this.act({ type: 'counterKick', seat: this.humanSeat, targetSeat, counter });
  }

  play(cardIds: number[]): void {
    this.act({ type: 'play', seat: this.humanSeat, cardIds });
    useGameStore.getState().clearSelected();
  }

  pass(): void {
    this.act({ type: 'pass', seat: this.humanSeat });
    useGameStore.getState().clearSelected();
  }

  playAgain(): void {
    this.newDeal();
  }

  leave(): void {
    if (this.timer) clearTimeout(this.timer);
    this.state = null;
    const store = useGameStore.getState();
    store.resetGame();
    store.setScreen('home');
  }
}

export const singlePlayer = new SinglePlayerController();
