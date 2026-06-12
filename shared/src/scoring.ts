import type { GameState } from './game.js';

/**
 * Per-farmer settlement: each farmer's stake against the landlord is
 *   baseScore × globalMultiplier × personal kick multiplier
 * where the kick multiplier is ×2 for a kicker (踹) and ×4 if the landlord
 * counter-kicked (反踹) them back. The landlord's delta is the sum of both
 * farmer stakes (won or lost).
 */
export function settle(state: GameState): number[] {
  if (state.landlordSeat === null || state.winner === null) {
    throw new Error('cannot settle an unfinished game');
  }
  const base = state.baseScore * state.globalMultiplier;
  const landlordWon = state.winner === 'landlord';
  const deltas = [0, 0, 0];
  for (const p of state.players) {
    if (p.seat === state.landlordSeat) continue;
    const stake = base * (p.kicked ? (p.counterKicked ? 4 : 2) : 1);
    deltas[p.seat] = landlordWon ? -stake : stake;
    deltas[state.landlordSeat]! += landlordWon ? stake : -stake;
  }
  return deltas;
}

export function kickMultiplier(kicked: boolean, counterKicked: boolean): number {
  return kicked ? (counterKicked ? 4 : 2) : 1;
}
