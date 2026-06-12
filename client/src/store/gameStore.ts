import { create } from 'zustand';
import type {
  Card,
  GameEvent,
  PlayerViewState,
  RoomStateInfo,
} from '@ddz/shared';
import { PATTERN_NAMES } from '@ddz/shared';
import { confetti, explode, rocketBlast } from '../effects/particles';
import { usePlayerStore } from './playerStore';

export type Screen = 'home' | 'room' | 'game';
export type Mode = 'single' | 'online';
export type ConnStatus = 'connected' | 'reconnecting' | 'bot';

export interface SeatMeta {
  nickname: string;
  isBot: boolean;
  connection: ConnStatus;
}

export interface Banner {
  text: string;
  kind: 'gold' | 'red' | 'purple' | 'blue';
  key: number;
}

interface TrickEntry {
  /** null = pass */
  cards: Card[] | null;
  patternType: string | null;
  key: number;
}

interface GameStore {
  screen: Screen;
  mode: Mode | null;
  room: RoomStateInfo | null;
  matchStatus: { queued: number; position: number } | null;
  view: PlayerViewState | null;
  seatMeta: Record<number, SeatMeta>;
  selected: number[];
  banner: Banner | null;
  bubbles: Record<number, { text: string; key: number }>;
  trick: Record<number, TrickEntry>;
  shakeKey: number;
  dealKey: number;
  deadline: { seat: number; at: number } | null;
  toast: string | null;
  resultRecorded: boolean;
  myPlayerId: string | null;

  setMyPlayerId: (id: string | null) => void;
  setScreen: (s: Screen) => void;
  setMode: (m: Mode | null) => void;
  setRoom: (r: RoomStateInfo | null) => void;
  setMatchStatus: (m: { queued: number; position: number } | null) => void;
  setSeatMeta: (meta: Record<number, SeatMeta>) => void;
  setConnection: (seat: number, status: ConnStatus) => void;
  setDeadline: (d: { seat: number; at: number } | null) => void;
  toggleSelect: (cardId: number) => void;
  setSelected: (ids: number[]) => void;
  clearSelected: () => void;
  showBanner: (text: string, kind?: Banner['kind']) => void;
  showToast: (text: string) => void;
  applyUpdate: (view: PlayerViewState, events: GameEvent[]) => void;
  resetGame: () => void;
}

let keySeq = 1;

export const useGameStore = create<GameStore>()((set, get) => ({
  screen: 'home',
  mode: null,
  room: null,
  matchStatus: null,
  view: null,
  seatMeta: {},
  selected: [],
  banner: null,
  bubbles: {},
  trick: {},
  shakeKey: 0,
  dealKey: 0,
  deadline: null,
  toast: null,
  resultRecorded: false,
  myPlayerId: null,

  setMyPlayerId: (myPlayerId) => set({ myPlayerId }),
  setScreen: (screen) => set({ screen }),
  setMode: (mode) => set({ mode }),
  setRoom: (room) => set({ room }),
  setMatchStatus: (matchStatus) => set({ matchStatus }),
  setSeatMeta: (seatMeta) => set({ seatMeta }),
  setConnection: (seat, status) =>
    set((s) => ({
      seatMeta: { ...s.seatMeta, [seat]: { ...(s.seatMeta[seat] ?? { nickname: '?', isBot: false }), connection: status } },
    })),
  setDeadline: (deadline) => set({ deadline }),

  toggleSelect: (cardId) =>
    set((s) => ({
      selected: s.selected.includes(cardId)
        ? s.selected.filter((id) => id !== cardId)
        : [...s.selected, cardId],
    })),
  setSelected: (selected) => set({ selected }),
  clearSelected: () => set({ selected: [] }),

  showBanner: (text, kind = 'gold') => {
    const key = keySeq++;
    set({ banner: { text, kind, key } });
    setTimeout(() => {
      if (get().banner?.key === key) set({ banner: null });
    }, 1800);
  },

  showToast: (text) => {
    set({ toast: text });
    setTimeout(() => {
      if (get().toast === text) set({ toast: null });
    }, 2500);
  },

  applyUpdate: (view, events) => {
    const prev = get().view;
    const newDeal =
      !prev ||
      prev.phase === 'ended' ||
      view.stateVersion < prev.stateVersion ||
      events.some((e) => e.type === 'redeal');
    set((s) => ({
      view,
      screen: 'game',
      selected: view.phase === 'playing' || view.phase === 'bidding' ? s.selected : [],
      dealKey: newDeal ? s.dealKey + 1 : s.dealKey,
      trick: newDeal ? {} : s.trick,
      resultRecorded: newDeal ? false : s.resultRecorded,
    }));
    if (newDeal && prev?.phase === 'ended') {
      // brand-new deal in the same session: drop selection
      set({ selected: [] });
    }
    for (const e of events) handleEvent(e, view, set, get);
  },

  resetGame: () =>
    set({
      view: null,
      selected: [],
      banner: null,
      bubbles: {},
      trick: {},
      deadline: null,
      mode: null,
      room: null,
      matchStatus: null,
      resultRecorded: false,
    }),
}));

function seatName(get: () => GameStore, seat: number): string {
  return get().seatMeta[seat]?.nickname ?? `玩家${seat + 1}`;
}

function bubble(
  set: (fn: (s: GameStore) => Partial<GameStore>) => void,
  get: () => GameStore,
  seat: number,
  text: string,
) {
  const key = keySeq++;
  set((s) => ({ bubbles: { ...s.bubbles, [seat]: { text, key } } }));
  setTimeout(() => {
    set((s) => {
      if (s.bubbles[seat]?.key !== key) return {};
      const next = { ...s.bubbles };
      delete next[seat];
      return { bubbles: next };
    });
  }, 2200);
}

const BID_TEXT: Record<string, string> = {
  half: '叫一半！',
  full: '叫满！',
  pass: '不叫',
  kick: '踹！',
};

function handleEvent(
  e: GameEvent,
  view: PlayerViewState,
  set: (fn: (s: GameStore) => Partial<GameStore>) => void,
  get: () => GameStore,
) {
  const showBanner = get().showBanner;
  switch (e.type) {
    case 'bid':
      bubble(set, get, e.seat, BID_TEXT[e.value] ?? e.value);
      if (e.value === 'kick') showBanner(`${seatName(get, e.seat)} 踹！×2`, 'red');
      break;
    case 'redeal':
      showBanner('无人叫地主，重新发牌', 'blue');
      break;
    case 'landlord':
      showBanner(`👑 ${seatName(get, e.seat)} 当地主${e.baseScore === 2 ? '（叫满）' : ''}`, 'gold');
      break;
    case 'counterKick':
      if (e.counter) {
        showBanner(`反踹 ${seatName(get, e.targetSeat)}！×4`, 'red');
      } else {
        bubble(set, get, e.landlordSeat, '不反踹');
      }
      break;
    case 'played': {
      const key = keySeq++;
      set((s) => ({
        trick: { ...s.trick, [e.seat]: { cards: e.pattern.cards, patternType: e.pattern.type, key } },
      }));
      if (e.pattern.type.startsWith('airplane')) showBanner('✈️ 飞机！', 'blue');
      break;
    }
    case 'passed': {
      const key = keySeq++;
      set((s) => ({ trick: { ...s.trick, [e.seat]: { cards: null, patternType: null, key } } }));
      if (e.freeLead) {
        setTimeout(() => set(() => ({ trick: {} })), 650);
      }
      break;
    }
    case 'bombPlayed':
      if (e.rocket) {
        showBanner('🚀 王炸！！', 'purple');
        rocketBlast();
      } else {
        showBanner('💣 炸弹！', 'red');
        explode();
      }
      set((s) => ({ shakeKey: s.shakeKey + 1 }));
      break;
    case 'spring':
      showBanner(e.kind === 'spring' ? '🌸 春天！×2' : '🌧 反春！×2', 'gold');
      break;
    case 'ended': {
      const me = view.players[view.mySeat];
      const won = me && ((e.winner === 'landlord') === (me.role === 'landlord'));
      const delta = e.scores[view.mySeat] ?? 0;
      if (!get().resultRecorded) {
        set(() => ({ resultRecorded: true }));
        usePlayerStore.getState().recordResult(!!won, delta);
      }
      if (won) confetti();
      break;
    }
    case 'playingStarted':
      break;
  }
}
