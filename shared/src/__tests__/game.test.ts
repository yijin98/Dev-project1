import { describe, expect, it } from 'vitest';
import { Card, cardFromId, seededRng } from '../cards.js';
import {
  GameState,
  applyAction,
  bidOptions,
  createGame,
  getVisibleState,
} from '../game.js';
import { settle } from '../scoring.js';

/** Card factory that keeps ids unique across multiple hands of one test. */
function deckFactory() {
  const suitIdx = new Map<number, number>();
  return (ranks: number[]): Card[] =>
    ranks.map((r) => {
      if (r === 16) return cardFromId(52);
      if (r === 17) return cardFromId(53);
      const i = suitIdx.get(r) ?? 0;
      suitIdx.set(r, i + 1);
      if (i > 3) throw new Error(`more than 4 cards of rank ${r}`);
      return cardFromId(i * 13 + (r - 3));
    });
}

function makePlaying(
  hands: [Card[], Card[], Card[]],
  opts: {
    landlordSeat?: number;
    baseScore?: number;
    kicked?: boolean[];
    counterKicked?: boolean[];
  } = {},
): GameState {
  const landlordSeat = opts.landlordSeat ?? 0;
  return {
    phase: 'playing',
    players: hands.map((hand, seat) => ({
      seat,
      hand,
      role: seat === landlordSeat ? ('landlord' as const) : ('farmer' as const),
      bid: null,
      kicked: opts.kicked?.[seat] ?? false,
      counterKicked: opts.counterKicked?.[seat] ?? false,
      playsMade: 0,
    })) as GameState['players'],
    bottom: [],
    bottomRevealed: true,
    firstBidder: landlordSeat,
    bidWinner: null,
    landlordSeat,
    currentSeat: landlordSeat,
    baseScore: opts.baseScore ?? 1,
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

const ids = (cards: Card[]) => cards.map((c) => c.id);

describe('bidding: half / full / pass / kick', () => {
  it('full grabs landlord over half; kicker enters counter-kick phase', () => {
    let s = createGame({ firstBidder: 0, rng: seededRng(7) });
    expect(bidOptions(s, 0)).toEqual(['half', 'full', 'pass']);

    s = applyAction(s, { type: 'bid', seat: 0, value: 'half' }).state;
    expect(bidOptions(s, 1)).toEqual(['full', 'kick', 'pass']);

    s = applyAction(s, { type: 'bid', seat: 1, value: 'kick' }).state;
    s = applyAction(s, { type: 'bid', seat: 2, value: 'full' }).state;

    expect(s.landlordSeat).toBe(2);
    expect(s.baseScore).toBe(2);
    expect(s.phase).toBe('counterKick');
    expect(s.counterKickQueue).toEqual([1]);
    expect(s.players[2].hand).toHaveLength(20);
    expect(s.players[1].kicked).toBe(true);

    // only the landlord may counter-kick
    expect(() =>
      applyAction(s, { type: 'counterKick', seat: 0, targetSeat: 1, counter: true }),
    ).toThrow();

    const r = applyAction(s, { type: 'counterKick', seat: 2, targetSeat: 1, counter: true });
    expect(r.state.phase).toBe('playing');
    expect(r.state.currentSeat).toBe(2);
    expect(r.state.players[1].counterKicked).toBe(true);
  });

  it('after an early full, later players can only kick or pass', () => {
    let s = createGame({ firstBidder: 0, rng: seededRng(8) });
    s = applyAction(s, { type: 'bid', seat: 0, value: 'full' }).state;
    expect(bidOptions(s, 1)).toEqual(['kick', 'pass']);
    s = applyAction(s, { type: 'bid', seat: 1, value: 'pass' }).state;
    s = applyAction(s, { type: 'bid', seat: 2, value: 'kick' }).state;
    expect(s.landlordSeat).toBe(0);
    expect(s.phase).toBe('counterKick');
    const r = applyAction(s, { type: 'counterKick', seat: 0, targetSeat: 2, counter: false });
    expect(r.state.phase).toBe('playing');
    expect(r.state.players[2].counterKicked).toBe(false);
  });

  it('kick is not available before anyone has called', () => {
    const s = createGame({ firstBidder: 1, rng: seededRng(9) });
    expect(bidOptions(s, 1)).not.toContain('kick');
    expect(() => applyAction(s, { type: 'bid', seat: 1, value: 'kick' })).toThrow();
    // out of turn
    expect(() => applyAction(s, { type: 'bid', seat: 0, value: 'pass' })).toThrow();
  });

  it('all pass redeals, rotating the first bidder; forced landlord after cap', () => {
    let s = createGame({ firstBidder: 0, rng: seededRng(10) });
    for (let round = 0; round < 3; round++) {
      const first = s.firstBidder;
      for (let i = 0; i < 3; i++) {
        s = applyAction(s, { type: 'bid', seat: s.currentSeat, value: 'pass' }, seededRng(round * 3 + i)).state;
      }
      expect(s.redealCount).toBe(round + 1);
      expect(s.firstBidder).toBe((first + 1) % 3);
      expect(s.phase).toBe('bidding');
      expect(s.players.every((p) => p.bid === null)).toBe(true);
    }
    // fourth all-pass round: first bidder is forced to take landlord at base 1
    const forced = s.firstBidder;
    for (let i = 0; i < 3; i++) {
      s = applyAction(s, { type: 'bid', seat: s.currentSeat, value: 'pass' }).state;
    }
    expect(s.phase).toBe('playing');
    expect(s.landlordSeat).toBe(forced);
    expect(s.baseScore).toBe(1);
    expect(s.players[forced]!.hand).toHaveLength(20);
  });
});

describe('playing: turn flow and pass rules', () => {
  it('two passes clear the table for a free lead, which cannot pass', () => {
    const c = deckFactory();
    let s = makePlaying([c([5, 10]), c([6, 6]), c([7, 7])]);
    expect(() => applyAction(s, { type: 'pass', seat: 0 })).toThrow(); // free lead

    s = applyAction(s, { type: 'play', seat: 0, cardIds: ids(s.players[0].hand.filter((x) => x.rank === 5)) }).state;
    s = applyAction(s, { type: 'pass', seat: 1 }).state;
    const r = applyAction(s, { type: 'pass', seat: 2 });
    expect(r.state.currentSeat).toBe(0);
    expect(r.state.lastPlay).toBeNull();
    expect(r.events[0]).toMatchObject({ type: 'passed', freeLead: true });
  });

  it('rejects plays that do not beat the table or use cards not in hand', () => {
    const c = deckFactory();
    let s = makePlaying([c([9, 9]), c([5, 12]), c([7, 7])]);
    const nine = s.players[0].hand[0]!;
    s = applyAction(s, { type: 'play', seat: 0, cardIds: [nine.id] }).state;
    const five = s.players[1].hand.find((x) => x.rank === 5)!;
    expect(() => applyAction(s, { type: 'play', seat: 1, cardIds: [five.id] })).toThrow(/beat/);
    // a card id the player does not hold
    expect(() => applyAction(s, { type: 'play', seat: 1, cardIds: [nine.id] })).toThrow();
    // out of turn
    expect(() => applyAction(s, { type: 'play', seat: 2, cardIds: [s.players[2].hand[0]!.id] })).toThrow();
  });

  it('bomb doubles the global multiplier', () => {
    const c = deckFactory();
    let s = makePlaying([c([3, 5]), c([8, 8, 8, 8, 4]), c([7, 9])]);
    s = applyAction(s, { type: 'play', seat: 0, cardIds: [s.players[0].hand.find((x) => x.rank === 3)!.id] }).state;
    const bomb = s.players[1].hand.filter((x) => x.rank === 8);
    const r = applyAction(s, { type: 'play', seat: 1, cardIds: ids(bomb) });
    expect(r.state.globalMultiplier).toBe(2);
    expect(r.events.some((e) => e.type === 'bombPlayed')).toBe(true);
  });
});

describe('endings, spring and settlement', () => {
  it('landlord win without spring: per-farmer kick multipliers apply', () => {
    const c = deckFactory();
    // landlord seat 0 (base 2), farmer 1 kicked+counter-kicked (×4), farmer 2 plain
    let s = makePlaying([c([5, 10]), c([6, 3]), c([4, 7])], {
      baseScore: 2,
      kicked: [false, true, false],
      counterKicked: [false, true, false],
    });
    s = applyAction(s, { type: 'play', seat: 0, cardIds: [s.players[0].hand.find((x) => x.rank === 5)!.id] }).state;
    s = applyAction(s, { type: 'play', seat: 1, cardIds: [s.players[1].hand.find((x) => x.rank === 6)!.id] }).state;
    s = applyAction(s, { type: 'pass', seat: 2 }).state;
    const r = applyAction(s, { type: 'play', seat: 0, cardIds: [s.players[0].hand.find((x) => x.rank === 10)!.id] });

    expect(r.state.phase).toBe('ended');
    expect(r.state.winner).toBe('landlord');
    expect(r.state.spring).toBeNull();
    // base 2 × global 1 → farmer1 pays 2×4=8, farmer2 pays 2
    expect(r.state.scores).toEqual([10, -8, -2]);
  });

  it('spring: farmers never played, global multiplier doubles', () => {
    const c = deckFactory();
    let s = makePlaying([c([5, 10]), c([6, 3]), c([4, 7])]);
    s = applyAction(s, { type: 'play', seat: 0, cardIds: [s.players[0].hand.find((x) => x.rank === 5)!.id] }).state;
    s = applyAction(s, { type: 'pass', seat: 1 }).state;
    s = applyAction(s, { type: 'pass', seat: 2 }).state;
    const r = applyAction(s, { type: 'play', seat: 0, cardIds: [s.players[0].hand.find((x) => x.rank === 10)!.id] });
    expect(r.state.spring).toBe('spring');
    expect(r.state.globalMultiplier).toBe(2);
    expect(r.state.scores).toEqual([4, -2, -2]);
  });

  it('anti-spring: landlord only led once and farmers win', () => {
    const c = deckFactory();
    let s = makePlaying([c([3, 4]), c([17, 5]), c([8, 9])]);
    s = applyAction(s, { type: 'play', seat: 0, cardIds: [s.players[0].hand.find((x) => x.rank === 3)!.id] }).state;
    s = applyAction(s, { type: 'play', seat: 1, cardIds: [s.players[1].hand.find((x) => x.rank === 17)!.id] }).state;
    s = applyAction(s, { type: 'pass', seat: 2 }).state;
    s = applyAction(s, { type: 'pass', seat: 0 }).state;
    const r = applyAction(s, { type: 'play', seat: 1, cardIds: [s.players[1].hand.find((x) => x.rank === 5)!.id] });
    expect(r.state.winner).toBe('farmers');
    expect(r.state.spring).toBe('antiSpring');
    expect(r.state.scores).toEqual([-4, 2, 2]);
  });

  it('settlement always sums to zero', () => {
    const c = deckFactory();
    const s = makePlaying([c([5]), c([6]), c([7])], {
      baseScore: 2,
      kicked: [false, true, true],
      counterKicked: [false, false, true],
    });
    const ended = { ...s, phase: 'ended' as const, winner: 'farmers' as const, globalMultiplier: 4 };
    const deltas = settle(ended);
    expect(deltas.reduce((a, b) => a + b, 0)).toBe(0);
    // base 2 × global 4 = 8; kicker ×2 = 16; counter-kicked kicker ×4 = 32
    expect(deltas).toEqual([-48, 16, 32]);
  });
});

describe('redacted views', () => {
  it('hides other hands and the bottom until revealed', () => {
    const s = createGame({ firstBidder: 0, rng: seededRng(3) });
    const view = getVisibleState(s, 1);
    expect(view.myHand).toHaveLength(17);
    expect(view.bottom).toBeNull();
    expect(view.players.map((p) => p.handCount)).toEqual([17, 17, 17]);
    expect(view.allHands).toBeNull();
    expect(view.myBidOptions).toEqual([]); // not seat 1's turn
  });
});
