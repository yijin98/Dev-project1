import {
  Card,
  RANK_BIG_JOKER,
  RANK_SMALL_JOKER,
  RANK_TWO,
  rankCounts,
} from '../cards.js';
import { Pattern, PatternType } from '../patterns.js';

const MAX_RUN_RANK = 14; // A

function mk(type: PatternType, mainRank: number, length: number, cards: Card[]): Pattern {
  return { type, mainRank, length, cards };
}

/**
 * Greedy hand decomposition into a small set of playable combos:
 * rocket and bombs are kept whole as assets, then longest airplanes and
 * straights, then pair straights, triples, pairs, singles.
 */
export function decomposeHand(hand: Card[]): Pattern[] {
  const counts = new Map(rankCounts(hand));
  const used = new Set<number>();
  const combos: Pattern[] = [];

  const take = (rank: number, n: number): Card[] => {
    const cards = hand.filter((c) => c.rank === rank && !used.has(c.id)).slice(0, n);
    for (const c of cards) used.add(c.id);
    counts.set(rank, (counts.get(rank) ?? 0) - cards.length);
    return cards;
  };

  // rocket
  if ((counts.get(RANK_SMALL_JOKER) ?? 0) > 0 && (counts.get(RANK_BIG_JOKER) ?? 0) > 0) {
    combos.push(
      mk('rocket', RANK_BIG_JOKER, 1, [...take(RANK_SMALL_JOKER, 1), ...take(RANK_BIG_JOKER, 1)]),
    );
  }
  // bombs
  for (const [r, c] of [...counts.entries()].sort((a, b) => a[0] - b[0])) {
    if (c === 4) combos.push(mk('bomb', r, 1, take(r, 4)));
  }

  // airplanes (consecutive triples, longest first)
  let found = true;
  while (found) {
    found = false;
    let best: number[] | null = null;
    for (let top = MAX_RUN_RANK; top >= 4; top--) {
      let len = 0;
      while (top - len >= 3 && (counts.get(top - len) ?? 0) >= 3) len++;
      if (len >= 2 && (!best || len > best.length)) {
        best = [];
        for (let r = top - len + 1; r <= top; r++) best.push(r);
      }
    }
    if (best) {
      const cards = best.flatMap((r) => take(r, 3));
      combos.push(mk('airplane', best[best.length - 1]!, best.length, cards));
      found = true;
    }
  }

  // straights (longest first, only consume ranks that still have cards)
  found = true;
  while (found) {
    found = false;
    let best: number[] | null = null;
    for (let top = MAX_RUN_RANK; top >= 7; top--) {
      let len = 0;
      while (top - len >= 3 && (counts.get(top - len) ?? 0) >= 1) len++;
      if (len >= 5 && (!best || len > best.length)) {
        best = [];
        for (let r = top - len + 1; r <= top; r++) best.push(r);
      }
    }
    if (best) {
      const cards = best.map((r) => take(r, 1)[0]!);
      combos.push(mk('straight', best[best.length - 1]!, best.length, cards));
      found = true;
    }
  }

  // pair straights
  found = true;
  while (found) {
    found = false;
    let best: number[] | null = null;
    for (let top = MAX_RUN_RANK; top >= 5; top--) {
      let len = 0;
      while (top - len >= 3 && (counts.get(top - len) ?? 0) >= 2) len++;
      if (len >= 3 && (!best || len > best.length)) {
        best = [];
        for (let r = top - len + 1; r <= top; r++) best.push(r);
      }
    }
    if (best) {
      const cards = best.flatMap((r) => take(r, 2));
      combos.push(mk('pairStraight', best[best.length - 1]!, best.length, cards));
      found = true;
    }
  }

  // triples, pairs, singles
  for (const [r, c] of [...counts.entries()].sort((a, b) => a[0] - b[0])) {
    if (c >= 3) combos.push(mk('triple', r, 1, take(r, 3)));
  }
  for (const [r, c] of [...counts.entries()].sort((a, b) => a[0] - b[0])) {
    if (c >= 2) combos.push(mk('pair', r, 1, take(r, 2)));
  }
  for (const [r, c] of [...counts.entries()].sort((a, b) => a[0] - b[0])) {
    if (c >= 1) combos.push(mk('single', r, 1, take(r, 1)));
  }

  return combos;
}

/** Rough 0..30 hand strength score used for bidding/kick decisions. */
export function handStrength(hand: Card[]): number {
  const counts = rankCounts(hand);
  const combos = decomposeHand(hand);
  let score = 0;
  const hasSmall = (counts.get(RANK_SMALL_JOKER) ?? 0) > 0;
  const hasBig = (counts.get(RANK_BIG_JOKER) ?? 0) > 0;
  if (hasSmall && hasBig) score += 10;
  else if (hasBig) score += 4;
  else if (hasSmall) score += 2;
  for (const [r, c] of counts) {
    if (c === 4) score += 7;
    if (r === RANK_TWO) score += c * 2.5;
    if (r === 14) score += c; // aces help
  }
  // fewer combos required to empty the hand = stronger
  score += Math.max(0, 9 - combos.length);
  return score;
}
