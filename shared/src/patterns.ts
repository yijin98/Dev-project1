import {
  Card,
  RANK_ACE,
  RANK_BIG_JOKER,
  RANK_SMALL_JOKER,
  rankCounts,
} from './cards.js';

export type PatternType =
  | 'single'
  | 'pair'
  | 'triple'
  | 'tripleSingle'
  | 'triplePair'
  | 'straight'
  | 'pairStraight'
  | 'airplane'
  | 'airplaneSingles'
  | 'airplanePairs'
  | 'fourTwoSingles'
  | 'fourTwoPairs'
  | 'bomb'
  | 'rocket';

export interface Pattern {
  type: PatternType;
  /** highest rank of the main component (triple run / straight top / quad / etc.) */
  mainRank: number;
  /** number of main units: straight cards, pair-straight pairs, airplane triples; 1 otherwise */
  length: number;
  cards: Card[];
}

export const PATTERN_NAMES: Record<PatternType, string> = {
  single: '单张',
  pair: '对子',
  triple: '三张',
  tripleSingle: '三带一',
  triplePair: '三带二',
  straight: '顺子',
  pairStraight: '连对',
  airplane: '飞机',
  airplaneSingles: '飞机带翅膀',
  airplanePairs: '飞机带翅膀',
  fourTwoSingles: '四带二',
  fourTwoPairs: '四带两对',
  bomb: '炸弹',
  rocket: '王炸',
};

function mk(type: PatternType, mainRank: number, length: number, cards: Card[]): Pattern {
  return { type, mainRank, length, cards };
}

function isConsecutive(ranks: number[]): boolean {
  for (let i = 1; i < ranks.length; i++) {
    if (ranks[i]! !== ranks[i - 1]! + 1) return false;
  }
  return true;
}

/** Straights / pair straights / airplanes may only use ranks 3..A (no 2, no jokers). */
const MAX_RUN_RANK = RANK_ACE;

/**
 * Parse a set of cards into all valid pattern interpretations.
 * Most selections have exactly one; ambiguous ones (e.g. airplane wings vs
 * four-with-two readings) return multiple candidates, "natural" reading first.
 */
export function parsePattern(cards: Card[]): Pattern[] {
  const n = cards.length;
  if (n === 0) return [];
  const counts = rankCounts(cards);
  const ranks = [...counts.keys()].sort((a, b) => a - b);
  const candidates: Pattern[] = [];

  if (n === 1) return [mk('single', cards[0]!.rank, 1, cards)];

  if (n === 2) {
    if (counts.has(RANK_SMALL_JOKER) && counts.has(RANK_BIG_JOKER)) {
      return [mk('rocket', RANK_BIG_JOKER, 1, cards)];
    }
    if (ranks.length === 1) return [mk('pair', ranks[0]!, 1, cards)];
    return [];
  }

  if (n === 3) {
    if (ranks.length === 1) return [mk('triple', ranks[0]!, 1, cards)];
    return [];
  }

  if (n === 4) {
    if (ranks.length === 1) return [mk('bomb', ranks[0]!, 1, cards)];
    const tripleRank = ranks.find((r) => counts.get(r) === 3);
    if (tripleRank !== undefined) candidates.push(mk('tripleSingle', tripleRank, 1, cards));
    return candidates;
  }

  if (n === 5 && ranks.length === 2) {
    const tripleRank = ranks.find((r) => counts.get(r) === 3);
    if (tripleRank !== undefined) candidates.push(mk('triplePair', tripleRank, 1, cards));
  }

  // straight: n>=5 distinct consecutive ranks, no 2/jokers
  if (n >= 5 && ranks.length === n && isConsecutive(ranks) && ranks[ranks.length - 1]! <= MAX_RUN_RANK) {
    candidates.push(mk('straight', ranks[ranks.length - 1]!, n, cards));
  }

  // pair straight: >=3 consecutive pairs, no 2/jokers
  if (
    n >= 6 &&
    n % 2 === 0 &&
    ranks.length === n / 2 &&
    ranks.every((r) => counts.get(r) === 2) &&
    isConsecutive(ranks) &&
    ranks[ranks.length - 1]! <= MAX_RUN_RANK
  ) {
    candidates.push(mk('pairStraight', ranks[ranks.length - 1]!, n / 2, cards));
  }

  // airplane family: consecutive runs of triples (ranks <= A), optionally with wings
  const tripleRanks = ranks.filter((r) => counts.get(r)! >= 3 && r <= MAX_RUN_RANK);
  for (let start = 0; start < tripleRanks.length; start++) {
    for (let end = start; end < tripleRanks.length; end++) {
      const run = tripleRanks.slice(start, end + 1);
      if (!isConsecutive(run)) break;
      const k = run.length;
      if (k < 2) continue;
      const top = run[k - 1]!;
      if (n === 3 * k && ranks.length === k) {
        candidates.push(mk('airplane', top, k, cards));
      } else if (n === 4 * k) {
        // k triples + k single wings (wings may be anything left over)
        candidates.push(mk('airplaneSingles', top, k, cards));
      } else if (n === 5 * k) {
        // wings must form k pairs
        const wingCounts = new Map(counts);
        for (const r of run) {
          const left = wingCounts.get(r)! - 3;
          if (left === 0) wingCounts.delete(r);
          else wingCounts.set(r, left);
        }
        const wingValues = [...wingCounts.values()];
        if (wingValues.every((c) => c % 2 === 0)) {
          candidates.push(mk('airplanePairs', top, k, cards));
        }
      }
    }
  }

  // four with two: quad + 2 singles (n=6) or 2 pairs (n=8)
  for (const quadRank of ranks) {
    if (counts.get(quadRank) !== 4) continue;
    if (n === 6) {
      // the two kickers must not be the rocket
      const kickers = cards.filter((c) => c.rank !== quadRank);
      const isRocket =
        kickers.length === 2 &&
        kickers.some((c) => c.rank === RANK_SMALL_JOKER) &&
        kickers.some((c) => c.rank === RANK_BIG_JOKER);
      if (!isRocket) candidates.push(mk('fourTwoSingles', quadRank, 1, cards));
    } else if (n === 8) {
      const kickerCounts = new Map(counts);
      kickerCounts.delete(quadRank);
      const vals = [...kickerCounts.values()];
      if (vals.reduce((a, b) => a + b, 0) === 4 && vals.every((c) => c % 2 === 0)) {
        candidates.push(mk('fourTwoPairs', quadRank, 1, cards));
      }
    }
  }

  // canonical order: pure shapes before wing/kicker readings, longer runs first
  const order = (p: Pattern): number => {
    switch (p.type) {
      case 'rocket': return 0;
      case 'bomb': return 1;
      case 'straight':
      case 'pairStraight':
      case 'airplane': return 2;
      default: return 3;
    }
  };
  candidates.sort((a, b) => order(a) - order(b) || b.length - a.length);
  return candidates;
}

/** true if pattern `a` beats pattern `b` */
export function beats(a: Pattern, b: Pattern): boolean {
  if (a.type === 'rocket') return true;
  if (b.type === 'rocket') return false;
  if (a.type === 'bomb') {
    return b.type === 'bomb' ? a.mainRank > b.mainRank : true;
  }
  if (b.type === 'bomb') return false;
  return a.type === b.type && a.length === b.length && a.mainRank > b.mainRank;
}

/**
 * Resolve a raw card selection to a single pattern.
 * With `toBeat` given, prefers an interpretation that beats it (resolves
 * ambiguity in favour of the player); otherwise returns the natural reading.
 */
export function selectPattern(cards: Card[], toBeat: Pattern | null = null): Pattern | null {
  const candidates = parsePattern(cards);
  if (candidates.length === 0) return null;
  if (toBeat) {
    const winning = candidates.find((c) => beats(c, toBeat));
    if (winning) return winning;
  }
  return candidates[0]!;
}

// ---------- enumeration of legal responses (AI + hint + tests) ----------

function pickByRank(hand: Card[], rank: number, count: number): Card[] {
  return hand.filter((c) => c.rank === rank).slice(0, count);
}

/**
 * Pick `num` kicker units (singles or pairs) from `hand` excluding `usedRanks`.
 * Prefers low ranks and avoids breaking larger groups where possible.
 */
function pickKickers(
  hand: Card[],
  usedRanks: Set<number>,
  num: number,
  unit: 1 | 2,
): Card[] | null {
  const counts = rankCounts(hand);
  const options = [...counts.entries()]
    .filter(([r, c]) => !usedRanks.has(r) && c >= unit)
    // prefer exact-size groups (true singles/pairs), then low rank
    .sort((a, b) => (a[1] === unit ? 0 : 1) - (b[1] === unit ? 0 : 1) || a[0] - b[0]);
  const picked: Card[] = [];
  for (const [r] of options) {
    if (picked.length / unit >= num) break;
    picked.push(...pickByRank(hand, r, unit));
  }
  if (picked.length / unit < num) return null;
  // forbid rocket as the two single kickers
  if (
    unit === 1 &&
    num === 2 &&
    picked.some((c) => c.rank === RANK_SMALL_JOKER) &&
    picked.some((c) => c.rank === RANK_BIG_JOKER)
  ) {
    return null;
  }
  return picked.slice(0, num * unit);
}

function findRuns(
  counts: Map<number, number>,
  minCount: number,
  runLength: number,
  minTopRank: number,
): number[][] {
  const runs: number[][] = [];
  for (let top = Math.max(minTopRank, 3 + runLength - 1); top <= MAX_RUN_RANK; top++) {
    let ok = true;
    for (let r = top - runLength + 1; r <= top; r++) {
      if ((counts.get(r) ?? 0) < minCount) {
        ok = false;
        break;
      }
    }
    if (ok) {
      const run: number[] = [];
      for (let r = top - runLength + 1; r <= top; r++) run.push(r);
      runs.push(run);
    }
  }
  return runs;
}

function collectRun(hand: Card[], run: number[], count: number): Card[] {
  const out: Card[] = [];
  for (const r of run) out.push(...pickByRank(hand, r, count));
  return out;
}

/**
 * Enumerate plays from `hand` that beat `toBeat` (ascending by strength,
 * bombs and rocket last). One reasonable kicker choice per main component.
 */
export function findAllBeats(hand: Card[], toBeat: Pattern): Pattern[] {
  const counts = rankCounts(hand);
  const ranksAsc = [...counts.keys()].sort((a, b) => a - b);
  const out: Pattern[] = [];

  const addBombsAndRocket = () => {
    for (const r of ranksAsc) {
      if (counts.get(r) === 4 && (toBeat.type !== 'bomb' || r > toBeat.mainRank)) {
        out.push(mk('bomb', r, 1, pickByRank(hand, r, 4)));
      }
    }
    if (counts.has(RANK_SMALL_JOKER) && counts.has(RANK_BIG_JOKER)) {
      out.push(
        mk('rocket', RANK_BIG_JOKER, 1, [
          ...pickByRank(hand, RANK_SMALL_JOKER, 1),
          ...pickByRank(hand, RANK_BIG_JOKER, 1),
        ]),
      );
    }
  };

  if (toBeat.type === 'rocket') return out;
  if (toBeat.type === 'bomb') {
    addBombsAndRocket();
    return out;
  }

  switch (toBeat.type) {
    case 'single':
      for (const r of ranksAsc) {
        if (r > toBeat.mainRank) out.push(mk('single', r, 1, pickByRank(hand, r, 1)));
      }
      break;
    case 'pair':
      for (const r of ranksAsc) {
        if (r > toBeat.mainRank && counts.get(r)! >= 2) {
          out.push(mk('pair', r, 1, pickByRank(hand, r, 2)));
        }
      }
      break;
    case 'triple':
      for (const r of ranksAsc) {
        if (r > toBeat.mainRank && counts.get(r)! >= 3) {
          out.push(mk('triple', r, 1, pickByRank(hand, r, 3)));
        }
      }
      break;
    case 'tripleSingle':
    case 'triplePair': {
      const unit = toBeat.type === 'tripleSingle' ? 1 : 2;
      for (const r of ranksAsc) {
        if (r > toBeat.mainRank && counts.get(r)! >= 3) {
          const main = pickByRank(hand, r, 3);
          const rest = hand.filter((c) => !main.some((m) => m.id === c.id));
          const kickers = pickKickers(rest, new Set([r]), 1, unit);
          if (kickers) out.push(mk(toBeat.type, r, 1, [...main, ...kickers]));
        }
      }
      break;
    }
    case 'straight':
    case 'pairStraight':
    case 'airplane': {
      const need = toBeat.type === 'straight' ? 1 : toBeat.type === 'pairStraight' ? 2 : 3;
      for (const run of findRuns(counts, need, toBeat.length, toBeat.mainRank + 1)) {
        out.push(mk(toBeat.type, run[run.length - 1]!, toBeat.length, collectRun(hand, run, need)));
      }
      break;
    }
    case 'airplaneSingles':
    case 'airplanePairs': {
      const unit = toBeat.type === 'airplaneSingles' ? 1 : 2;
      for (const run of findRuns(counts, 3, toBeat.length, toBeat.mainRank + 1)) {
        const main = collectRun(hand, run, 3);
        const rest = hand.filter((c) => !main.some((m) => m.id === c.id));
        const kickers = pickKickers(rest, new Set(run), toBeat.length, unit);
        if (kickers) {
          out.push(mk(toBeat.type, run[run.length - 1]!, toBeat.length, [...main, ...kickers]));
        }
      }
      break;
    }
    case 'fourTwoSingles':
    case 'fourTwoPairs': {
      const unit = toBeat.type === 'fourTwoSingles' ? 1 : 2;
      for (const r of ranksAsc) {
        if (r > toBeat.mainRank && counts.get(r) === 4) {
          const main = pickByRank(hand, r, 4);
          const rest = hand.filter((c) => c.rank !== r);
          const kickers = pickKickers(rest, new Set([r]), 2, unit);
          if (kickers) out.push(mk(toBeat.type, r, 1, [...main, ...kickers]));
        }
      }
      break;
    }
  }

  addBombsAndRocket();
  return out;
}
