import {
  Card,
  Rng,
  cardsByIds,
  deal,
  removeCards,
  sortHand,
} from './cards.js';
import { Pattern, beats, selectPattern } from './patterns.js';
import { settle } from './scoring.js';

export type Phase = 'bidding' | 'counterKick' | 'playing' | 'ended';
export type BidValue = 'half' | 'full' | 'pass' | 'kick';
export type Role = 'landlord' | 'farmer';
export type Winner = 'landlord' | 'farmers';

export interface PlayerState {
  seat: number;
  hand: Card[];
  role: Role | null;
  bid: BidValue | null;
  kicked: boolean;
  counterKicked: boolean;
  playsMade: number;
}

export interface LastPlay {
  seat: number;
  pattern: Pattern;
}

export interface GameState {
  phase: Phase;
  players: [PlayerState, PlayerState, PlayerState];
  bottom: Card[];
  bottomRevealed: boolean;
  firstBidder: number;
  bidWinner: { seat: number; value: 'half' | 'full' } | null;
  landlordSeat: number | null;
  currentSeat: number;
  /** 1 = 叫一半, 2 = 叫满 */
  baseScore: number;
  /** bombs / rocket / spring multiplier, shared by the whole table */
  globalMultiplier: number;
  spring: 'spring' | 'antiSpring' | null;
  lastPlay: LastPlay | null;
  counterKickQueue: number[];
  redealCount: number;
  winner: Winner | null;
  /** score deltas per seat, set when the game ends */
  scores: number[] | null;
  stateVersion: number;
}

export type GameAction =
  | { type: 'bid'; seat: number; value: BidValue }
  | { type: 'counterKick'; seat: number; targetSeat: number; counter: boolean }
  | { type: 'play'; seat: number; cardIds: number[] }
  | { type: 'pass'; seat: number };

export type GameEvent =
  | { type: 'bid'; seat: number; value: BidValue; nextSeat: number | null }
  | { type: 'redeal'; redealCount: number }
  | { type: 'landlord'; seat: number; bottom: Card[]; baseScore: number; forced: boolean }
  | { type: 'counterKick'; landlordSeat: number; targetSeat: number; counter: boolean }
  | { type: 'playingStarted'; seat: number }
  | {
      type: 'played';
      seat: number;
      pattern: Pattern;
      remaining: number;
      nextSeat: number | null;
    }
  | { type: 'passed'; seat: number; nextSeat: number; freeLead: boolean }
  | { type: 'bombPlayed'; seat: number; rocket: boolean; globalMultiplier: number }
  | { type: 'spring'; kind: 'spring' | 'antiSpring'; globalMultiplier: number }
  | { type: 'ended'; winner: Winner; scores: number[] };

export class GameError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

const MAX_REDEALS = 3;

function makePlayers(hands: [Card[], Card[], Card[]]): [PlayerState, PlayerState, PlayerState] {
  return hands.map((hand, seat) => ({
    seat,
    hand,
    role: null,
    bid: null,
    kicked: false,
    counterKicked: false,
    playsMade: 0,
  })) as [PlayerState, PlayerState, PlayerState];
}

export function createGame(options: { firstBidder?: number; rng?: Rng } = {}): GameState {
  const rng = options.rng ?? Math.random;
  const firstBidder = options.firstBidder ?? Math.floor(rng() * 3);
  const { hands, bottom } = deal(rng);
  return {
    phase: 'bidding',
    players: makePlayers(hands),
    bottom,
    bottomRevealed: false,
    firstBidder,
    bidWinner: null,
    landlordSeat: null,
    currentSeat: firstBidder,
    baseScore: 1,
    globalMultiplier: 1,
    spring: null,
    lastPlay: null,
    counterKickQueue: [],
    redealCount: 0,
    winner: null,
    scores: null,
    stateVersion: 0,
  };
}

export function nextSeat(seat: number): number {
  return (seat + 1) % 3;
}

/** Legal bid choices for `seat` right now (empty when it is not their turn). */
export function bidOptions(state: GameState, seat: number): BidValue[] {
  if (state.phase !== 'bidding' || state.currentSeat !== seat) return [];
  if (!state.bidWinner) return ['half', 'full', 'pass'];
  if (state.bidWinner.value === 'half') return ['full', 'kick', 'pass'];
  return ['kick', 'pass'];
}

export interface ApplyResult {
  state: GameState;
  events: GameEvent[];
}

/**
 * Pure-ish reducer: returns a new state plus domain events. `rng` is only
 * consumed when an all-pass bidding round forces a redeal.
 */
export function applyAction(state: GameState, action: GameAction, rng: Rng = Math.random): ApplyResult {
  switch (action.type) {
    case 'bid':
      return applyBid(state, action.seat, action.value, rng);
    case 'counterKick':
      return applyCounterKick(state, action.seat, action.targetSeat, action.counter);
    case 'play':
      return applyPlay(state, action.seat, action.cardIds);
    case 'pass':
      return applyPass(state, action.seat);
  }
}

function clone(state: GameState): GameState {
  return {
    ...state,
    players: state.players.map((p) => ({ ...p, hand: [...p.hand] })) as GameState['players'],
    bottom: [...state.bottom],
    counterKickQueue: [...state.counterKickQueue],
    scores: state.scores ? [...state.scores] : null,
    stateVersion: state.stateVersion + 1,
  };
}

function applyBid(state: GameState, seat: number, value: BidValue, rng: Rng): ApplyResult {
  if (state.phase !== 'bidding') throw new GameError('WRONG_PHASE', 'not in bidding phase');
  if (state.currentSeat !== seat) throw new GameError('NOT_YOUR_TURN', 'not your turn');
  if (!bidOptions(state, seat).includes(value)) {
    throw new GameError('INVALID_BID', `bid "${value}" not available`);
  }

  const s = clone(state);
  const player = s.players[seat]!;
  player.bid = value;
  if (value === 'kick') player.kicked = true;
  if (value === 'half') s.bidWinner = { seat, value: 'half' };
  if (value === 'full') s.bidWinner = { seat, value: 'full' };

  const events: GameEvent[] = [];
  const allBid = s.players.every((p) => p.bid !== null);

  if (!allBid) {
    s.currentSeat = nextSeat(seat);
    events.push({ type: 'bid', seat, value, nextSeat: s.currentSeat });
    return { state: s, events };
  }

  events.push({ type: 'bid', seat, value, nextSeat: null });

  if (!s.bidWinner) {
    // everyone passed
    if (s.redealCount >= MAX_REDEALS) {
      // force the first bidder to take landlord at base score 1
      events.push(...becomeLandlord(s, s.firstBidder, 1, true));
      return { state: s, events };
    }
    const { hands, bottom } = deal(rng);
    const players = makePlayers(hands);
    s.players = players;
    s.bottom = bottom;
    s.redealCount += 1;
    s.firstBidder = nextSeat(s.firstBidder);
    s.currentSeat = s.firstBidder;
    s.bidWinner = null;
    events.push({ type: 'redeal', redealCount: s.redealCount });
    return { state: s, events };
  }

  events.push(...becomeLandlord(s, s.bidWinner.seat, s.bidWinner.value === 'full' ? 2 : 1, false));
  return { state: s, events };
}

function becomeLandlord(s: GameState, seat: number, baseScore: number, forced: boolean): GameEvent[] {
  const events: GameEvent[] = [];
  s.landlordSeat = seat;
  s.baseScore = baseScore;
  s.bottomRevealed = true;
  for (const p of s.players) p.role = p.seat === seat ? 'landlord' : 'farmer';
  const landlord = s.players[seat]!;
  landlord.hand = sortHand([...landlord.hand, ...s.bottom]);
  events.push({ type: 'landlord', seat, bottom: s.bottom, baseScore, forced });

  s.counterKickQueue = s.players.filter((p) => p.kicked && p.seat !== seat).map((p) => p.seat);
  if (s.counterKickQueue.length > 0) {
    s.phase = 'counterKick';
    s.currentSeat = seat;
  } else {
    s.phase = 'playing';
    s.currentSeat = seat;
    events.push({ type: 'playingStarted', seat });
  }
  return events;
}

function applyCounterKick(
  state: GameState,
  seat: number,
  targetSeat: number,
  counter: boolean,
): ApplyResult {
  if (state.phase !== 'counterKick') throw new GameError('WRONG_PHASE', 'not in counter-kick phase');
  if (seat !== state.landlordSeat) throw new GameError('NOT_YOUR_TURN', 'only the landlord can counter-kick');
  if (!state.counterKickQueue.includes(targetSeat)) {
    throw new GameError('INVALID_TARGET', 'target did not kick or was already decided');
  }

  const s = clone(state);
  s.counterKickQueue = s.counterKickQueue.filter((t) => t !== targetSeat);
  if (counter) s.players[targetSeat]!.counterKicked = true;

  const events: GameEvent[] = [
    { type: 'counterKick', landlordSeat: seat, targetSeat, counter },
  ];
  if (s.counterKickQueue.length === 0) {
    s.phase = 'playing';
    s.currentSeat = s.landlordSeat!;
    events.push({ type: 'playingStarted', seat: s.currentSeat });
  }
  return { state: s, events };
}

function applyPlay(state: GameState, seat: number, cardIds: number[]): ApplyResult {
  if (state.phase !== 'playing') throw new GameError('WRONG_PHASE', 'not in playing phase');
  if (state.currentSeat !== seat) throw new GameError('NOT_YOUR_TURN', 'not your turn');

  const player = state.players[seat]!;
  const cards = cardsByIds(player.hand, cardIds);
  if (!cards || cards.length === 0) throw new GameError('INVALID_CARDS', 'cards not in hand');

  const toBeat = state.lastPlay ? state.lastPlay.pattern : null;
  const pattern = selectPattern(cards, toBeat);
  if (!pattern) throw new GameError('INVALID_PATTERN', 'not a valid pattern');
  if (toBeat && !beats(pattern, toBeat)) {
    throw new GameError('DOES_NOT_BEAT', 'does not beat the previous play');
  }

  const s = clone(state);
  const p = s.players[seat]!;
  p.hand = removeCards(p.hand, cards);
  p.playsMade += 1;
  s.lastPlay = { seat, pattern };

  const events: GameEvent[] = [];
  if (pattern.type === 'bomb' || pattern.type === 'rocket') {
    s.globalMultiplier *= 2;
    events.push({
      type: 'bombPlayed',
      seat,
      rocket: pattern.type === 'rocket',
      globalMultiplier: s.globalMultiplier,
    });
  }

  if (p.hand.length === 0) {
    s.phase = 'ended';
    s.winner = p.role === 'landlord' ? 'landlord' : 'farmers';
    detectSpring(s, events);
    s.scores = settle(s);
    events.push({ type: 'played', seat, pattern, remaining: 0, nextSeat: null });
    events.push({ type: 'ended', winner: s.winner, scores: s.scores });
    return { state: s, events };
  }

  s.currentSeat = nextSeat(seat);
  events.push({ type: 'played', seat, pattern, remaining: p.hand.length, nextSeat: s.currentSeat });
  return { state: s, events };
}

function detectSpring(s: GameState, events: GameEvent[]): void {
  const landlord = s.players[s.landlordSeat!]!;
  const farmers = s.players.filter((p) => p.role === 'farmer');
  if (s.winner === 'landlord' && farmers.every((f) => f.playsMade === 0)) {
    s.spring = 'spring';
    s.globalMultiplier *= 2;
    events.push({ type: 'spring', kind: 'spring', globalMultiplier: s.globalMultiplier });
  } else if (s.winner === 'farmers' && landlord.playsMade === 1) {
    s.spring = 'antiSpring';
    s.globalMultiplier *= 2;
    events.push({ type: 'spring', kind: 'antiSpring', globalMultiplier: s.globalMultiplier });
  }
}

function applyPass(state: GameState, seat: number): ApplyResult {
  if (state.phase !== 'playing') throw new GameError('WRONG_PHASE', 'not in playing phase');
  if (state.currentSeat !== seat) throw new GameError('NOT_YOUR_TURN', 'not your turn');
  if (!state.lastPlay) throw new GameError('CANNOT_PASS', 'cannot pass on a free lead');

  const s = clone(state);
  s.currentSeat = nextSeat(seat);
  let freeLead = false;
  if (s.currentSeat === s.lastPlay!.seat) {
    s.lastPlay = null;
    freeLead = true;
  }
  return {
    state: s,
    events: [{ type: 'passed', seat, nextSeat: s.currentSeat, freeLead }],
  };
}

// ---------- redacted per-player view ----------

export interface PublicPlayer {
  seat: number;
  handCount: number;
  role: Role | null;
  bid: BidValue | null;
  kicked: boolean;
  counterKicked: boolean;
}

export interface ViewLastPlay {
  seat: number;
  cards: Card[];
  patternType: Pattern['type'];
}

export interface PlayerViewState {
  phase: Phase;
  mySeat: number;
  myHand: Card[];
  players: PublicPlayer[];
  bottom: Card[] | null;
  firstBidder: number;
  landlordSeat: number | null;
  currentSeat: number;
  baseScore: number;
  globalMultiplier: number;
  spring: 'spring' | 'antiSpring' | null;
  lastPlay: ViewLastPlay | null;
  counterKickQueue: number[];
  myBidOptions: BidValue[];
  canPass: boolean;
  redealCount: number;
  winner: Winner | null;
  scores: number[] | null;
  allHands: Card[][] | null;
  stateVersion: number;
}

export function getVisibleState(state: GameState, seat: number): PlayerViewState {
  const ended = state.phase === 'ended';
  return {
    phase: state.phase,
    mySeat: seat,
    myHand: [...state.players[seat]!.hand],
    players: state.players.map((p) => ({
      seat: p.seat,
      handCount: p.hand.length,
      role: p.role,
      bid: p.bid,
      kicked: p.kicked,
      counterKicked: p.counterKicked,
    })),
    bottom: state.bottomRevealed ? [...state.bottom] : null,
    firstBidder: state.firstBidder,
    landlordSeat: state.landlordSeat,
    currentSeat: state.currentSeat,
    baseScore: state.baseScore,
    globalMultiplier: state.globalMultiplier,
    spring: state.spring,
    lastPlay: state.lastPlay
      ? {
          seat: state.lastPlay.seat,
          cards: [...state.lastPlay.pattern.cards],
          patternType: state.lastPlay.pattern.type,
        }
      : null,
    counterKickQueue: [...state.counterKickQueue],
    myBidOptions: bidOptions(state, seat),
    canPass:
      state.phase === 'playing' &&
      state.currentSeat === seat &&
      state.lastPlay !== null &&
      state.lastPlay.seat !== seat,
    redealCount: state.redealCount,
    winner: state.winner,
    scores: state.scores,
    allHands: ended ? state.players.map((p) => [...p.hand]) : null,
    stateVersion: state.stateVersion,
  };
}
