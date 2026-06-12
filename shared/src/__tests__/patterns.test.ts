import { describe, expect, it } from 'vitest';
import { Card, cardFromId } from '../cards.js';
import { beats, findAllBeats, parsePattern, selectPattern } from '../patterns.js';

/** Build cards from rank values (3..15, 16=small joker, 17=big joker). */
function cs(ranks: number[]): Card[] {
  const suitIdx = new Map<number, number>();
  return ranks.map((r) => {
    if (r === 16) return cardFromId(52);
    if (r === 17) return cardFromId(53);
    const i = suitIdx.get(r) ?? 0;
    suitIdx.set(r, i + 1);
    if (i > 3) throw new Error(`more than 4 cards of rank ${r}`);
    return cardFromId(i * 13 + (r - 3));
  });
}

const one = (ranks: number[]) => {
  const c = parsePattern(cs(ranks));
  expect(c.length).toBeGreaterThan(0);
  return c[0]!;
};

describe('parsePattern basics', () => {
  it('detects singles, pairs, triples', () => {
    expect(one([7]).type).toBe('single');
    expect(one([9, 9]).type).toBe('pair');
    expect(one([12, 12, 12]).type).toBe('triple');
  });

  it('rocket is exactly both jokers, never a pair', () => {
    expect(one([16, 17]).type).toBe('rocket');
    expect(parsePattern(cs([16, 17])).every((p) => p.type !== 'pair')).toBe(true);
  });

  it('bomb is four of a kind', () => {
    expect(one([8, 8, 8, 8]).type).toBe('bomb');
  });

  it('triple with one / pair kickers', () => {
    expect(one([5, 5, 5, 17]).type).toBe('tripleSingle');
    expect(one([5, 5, 5, 9, 9]).type).toBe('triplePair');
    expect(parsePattern(cs([5, 5, 5, 9, 8]))).toHaveLength(0); // 3+2 different singles is not a play
  });
});

describe('straights and runs exclude 2 and jokers', () => {
  it('valid straights', () => {
    expect(one([3, 4, 5, 6, 7]).type).toBe('straight');
    const aHigh = one([10, 11, 12, 13, 14]);
    expect(aHigh.type).toBe('straight');
    expect(aHigh.mainRank).toBe(14);
  });

  it('straight may not contain 2 or jokers and needs 5+ cards', () => {
    expect(parsePattern(cs([11, 12, 13, 14, 15]))).toHaveLength(0); // JQKA2
    expect(parsePattern(cs([3, 4, 5, 6]))).toHaveLength(0);
  });

  it('pair straight needs 3+ consecutive pairs, no 2s', () => {
    expect(one([3, 3, 4, 4, 5, 5]).type).toBe('pairStraight');
    expect(one([12, 12, 13, 13, 14, 14]).type).toBe('pairStraight');
    expect(parsePattern(cs([13, 13, 14, 14, 15, 15]))).toHaveLength(0); // KKAA22
    expect(parsePattern(cs([3, 3, 4, 4]))).toHaveLength(0);
  });

  it('airplane and wings', () => {
    expect(one([3, 3, 3, 4, 4, 4]).type).toBe('airplane');
    expect(one([3, 3, 3, 4, 4, 4, 9, 15]).type).toBe('airplaneSingles');
    expect(one([3, 3, 3, 4, 4, 4, 9, 9, 10, 10]).type).toBe('airplanePairs');
    // wings count must equal triple count: 2 triples + 3 singles is invalid
    expect(parsePattern(cs([3, 3, 3, 4, 4, 4, 9, 10, 11]))).toHaveLength(0);
    // triples of 2s cannot form an airplane (but AAA+222 with wings? run must stay <= A)
    expect(parsePattern(cs([14, 14, 14, 15, 15, 15]))).toHaveLength(0);
  });

  it('pure airplane is preferred over wing readings of the same cards', () => {
    const cands = parsePattern(cs([6, 6, 6, 7, 7, 7, 8, 8, 8, 9, 9, 9]));
    expect(cands[0]!.type).toBe('airplane');
    expect(cands[0]!.length).toBe(4);
    expect(cands.some((p) => p.type === 'airplaneSingles')).toBe(true);
  });
});

describe('four with two', () => {
  it('quad plus two singles / two pairs', () => {
    expect(one([5, 5, 5, 5, 3, 9]).type).toBe('fourTwoSingles');
    expect(one([5, 5, 5, 5, 3, 3, 9, 9]).type).toBe('fourTwoPairs');
  });

  it('four-two is not a bomb and rocket cannot be the kickers', () => {
    const p = one([5, 5, 5, 5, 3, 9]);
    expect(beats(p, one([6, 6, 6, 6]))).toBe(false);
    expect(parsePattern(cs([5, 5, 5, 5, 16, 17]))).toHaveLength(0);
  });

  it('split pair as two single kickers is allowed', () => {
    expect(one([5, 5, 5, 5, 3, 3]).type).toBe('fourTwoSingles');
  });
});

describe('beats', () => {
  it('same type and length, higher main rank', () => {
    expect(beats(one([9, 9]), one([8, 8]))).toBe(true);
    expect(beats(one([8, 8]), one([9, 9]))).toBe(false);
    expect(beats(one([4, 5, 6, 7, 8]), one([3, 4, 5, 6, 7]))).toBe(true);
    // different straight lengths never compare
    expect(beats(one([3, 4, 5, 6, 7, 8]), one([3, 4, 5, 6, 7]))).toBe(false);
  });

  it('cross-type comparisons only via bombs and rocket', () => {
    expect(beats(one([9, 9]), one([10]))).toBe(false);
    expect(beats(one([3, 3, 3, 3]), one([14, 14]))).toBe(true);
    expect(beats(one([4, 4, 4, 4]), one([3, 3, 3, 3]))).toBe(true);
    expect(beats(one([3, 3, 3, 3]), one([4, 4, 4, 4]))).toBe(false);
    expect(beats(one([16, 17]), one([15, 15, 15, 15]))).toBe(true);
    expect(beats(one([15, 15, 15, 15]), one([16, 17]))).toBe(false);
  });
});

describe('selectPattern ambiguity resolution', () => {
  it('prefers the interpretation that beats the table', () => {
    const cards = cs([7, 7, 7, 8, 8, 8, 9, 9, 9, 6, 6, 6]);
    // natural reading: pure airplane of 4 (6-9)
    expect(selectPattern(cards)!.type).toBe('airplane');
    // but against an airplaneSingles of 3 it resolves to the wing reading
    const toBeat = selectPattern(cs([3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 7, 8]))!;
    expect(toBeat.type).toBe('airplaneSingles');
    const resolved = selectPattern(cards, toBeat)!;
    expect(resolved.type).toBe('airplaneSingles');
    expect(beats(resolved, toBeat)).toBe(true);
  });
});

describe('findAllBeats', () => {
  it('finds singles in ascending order plus bombs and rocket', () => {
    const hand = cs([3, 7, 7, 7, 7, 16, 17]);
    const res = findAllBeats(hand, one([5]));
    expect(res[0]!.type).toBe('single');
    expect(res[0]!.mainRank).toBe(7);
    expect(res.some((p) => p.type === 'bomb')).toBe(true);
    expect(res[res.length - 1]!.type).toBe('rocket');
  });

  it('only bigger bombs and rocket beat a bomb', () => {
    const hand = cs([5, 5, 5, 5, 9, 9, 9, 9, 16, 17]);
    const res = findAllBeats(hand, one([7, 7, 7, 7]));
    expect(res.map((p) => p.type)).toEqual(['bomb', 'rocket']);
    expect(res[0]!.mainRank).toBe(9);
  });

  it('nothing beats a rocket', () => {
    const hand = cs([15, 15, 15, 15]);
    expect(findAllBeats(hand, one([16, 17]))).toHaveLength(0);
  });

  it('straight responses respect length and rank window', () => {
    const hand = cs([5, 6, 7, 8, 9, 10]);
    const res = findAllBeats(hand, one([4, 5, 6, 7, 8]));
    expect(res.length).toBeGreaterThan(0);
    expect(res.every((p) => p.type === 'straight' && p.length === 5 && p.mainRank > 8)).toBe(true);
  });
});
