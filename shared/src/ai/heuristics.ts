import type { PlayerViewState } from '../game.js';
import { Pattern, parsePattern } from '../patterns.js';
import { rankCounts } from '../cards.js';

/** Reconstruct the full Pattern of the table's last play from a view. */
export function lastPlayPattern(view: PlayerViewState): Pattern | null {
  if (!view.lastPlay) return null;
  const candidates = parsePattern(view.lastPlay.cards);
  return candidates.find((p) => p.type === view.lastPlay!.patternType) ?? candidates[0] ?? null;
}

export function isFarmerPartner(view: PlayerViewState, mySeat: number, otherSeat: number): boolean {
  const me = view.players[mySeat];
  const other = view.players[otherSeat];
  return me?.role === 'farmer' && other?.role === 'farmer';
}

/** Lowest remaining hand count among my opponents. */
export function enemyMinHandCount(view: PlayerViewState): number {
  const me = view.players[view.mySeat]!;
  let min = Infinity;
  for (const p of view.players) {
    if (p.seat === view.mySeat) continue;
    const isEnemy = me.role === 'landlord' ? p.role === 'farmer' : p.role === 'landlord';
    if (isEnemy) min = Math.min(min, p.handCount);
  }
  return min;
}

/** Whether playing this pattern would split up a bomb held in `hand`. */
export function breaksBomb(pattern: Pattern, handCounts: Map<number, number>): boolean {
  if (pattern.type === 'bomb' || pattern.type === 'rocket') return false;
  const usedByRank = rankCounts(pattern.cards);
  for (const [r, used] of usedByRank) {
    if ((handCounts.get(r) ?? 0) === 4 && used < 4) return true;
  }
  return false;
}
