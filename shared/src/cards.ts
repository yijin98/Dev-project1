export type Suit = 'spades' | 'hearts' | 'clubs' | 'diamonds' | 'joker';

/**
 * rank (rankValue): 3..15 = 3,4,...,10,J(11),Q(12),K(13),A(14),2(15)
 * 16 = small joker, 17 = big joker
 */
export interface Card {
  id: number; // 0..53
  suit: Suit;
  rank: number;
}

export const RANK_SMALL_JOKER = 16;
export const RANK_BIG_JOKER = 17;
export const RANK_TWO = 15;
export const RANK_ACE = 14;

const SUITS: Suit[] = ['spades', 'hearts', 'clubs', 'diamonds'];

export function cardFromId(id: number): Card {
  if (id < 0 || id > 53) throw new Error(`invalid card id ${id}`);
  if (id === 52) return { id, suit: 'joker', rank: RANK_SMALL_JOKER };
  if (id === 53) return { id, suit: 'joker', rank: RANK_BIG_JOKER };
  const suit = SUITS[Math.floor(id / 13)]!;
  const rank = (id % 13) + 3; // 3..15
  return { id, suit, rank };
}

export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (let id = 0; id < 54; id++) deck.push(cardFromId(id));
  return deck;
}

export type Rng = () => number;

/** Deterministic RNG for tests (mulberry32). */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: T[], rng: Rng = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

export interface Deal {
  hands: [Card[], Card[], Card[]];
  bottom: Card[];
}

export function deal(rng: Rng = Math.random): Deal {
  const deck = shuffle(createDeck(), rng);
  return {
    hands: [
      sortHand(deck.slice(0, 17)),
      sortHand(deck.slice(17, 34)),
      sortHand(deck.slice(34, 51)),
    ],
    bottom: sortHand(deck.slice(51)),
  };
}

/** Sort descending by rank (big joker first), suits grouped for stable display. */
export function sortHand(cards: Card[]): Card[] {
  return [...cards].sort((a, b) => b.rank - a.rank || a.suit.localeCompare(b.suit));
}

const RANK_NAMES: Record<number, string> = {
  3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10',
  11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '2',
  16: '小王', 17: '大王',
};

export function rankName(rank: number): string {
  return RANK_NAMES[rank] ?? '?';
}

/** rank histogram: rank -> count */
export function rankCounts(cards: Card[]): Map<number, number> {
  const counts = new Map<number, number>();
  for (const c of cards) counts.set(c.rank, (counts.get(c.rank) ?? 0) + 1);
  return counts;
}

export function cardsByIds(hand: Card[], ids: number[]): Card[] | null {
  const result: Card[] = [];
  for (const id of ids) {
    const card = hand.find((c) => c.id === id);
    if (!card) return null;
    result.push(card);
  }
  if (new Set(ids).size !== ids.length) return null;
  return result;
}

export function removeCards(hand: Card[], cards: Card[]): Card[] {
  const ids = new Set(cards.map((c) => c.id));
  return hand.filter((c) => !ids.has(c.id));
}
