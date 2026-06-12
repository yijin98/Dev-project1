import { describe, expect, it } from 'vitest';
import { seededRng } from '../cards.js';
import { applyAction, createGame, getVisibleState } from '../game.js';
import { decideAction } from '../ai/bot.js';
import { decomposeHand } from '../ai/decompose.js';
import { parsePattern } from '../patterns.js';

describe('decomposeHand', () => {
  it('consumes the whole hand into valid combos', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const game = createGame({ firstBidder: 0, rng: seededRng(seed) });
      for (const p of game.players) {
        const combos = decomposeHand(p.hand);
        const total = combos.reduce((a, c) => a + c.cards.length, 0);
        expect(total).toBe(p.hand.length);
        for (const combo of combos) {
          const parsed = parsePattern(combo.cards);
          expect(parsed.some((x) => x.type === combo.type)).toBe(true);
        }
      }
    }
  });
});

describe('bot self-play', () => {
  it('500 seeded games terminate with legal moves and zero-sum scores', () => {
    for (let g = 1; g <= 500; g++) {
      const rng = seededRng(g);
      let state = createGame({ firstBidder: g % 3, rng });
      let steps = 0;
      while (state.phase !== 'ended') {
        const view = getVisibleState(state, state.currentSeat);
        const action = decideAction(view);
        // applyAction throws on any illegal bot move, failing the test
        state = applyAction(state, action, rng).state;
        if (++steps > 800) throw new Error(`game ${g} did not terminate`);
      }
      expect(state.scores).not.toBeNull();
      expect(state.scores!.reduce((a, b) => a + b, 0)).toBe(0);
      expect(state.players.some((p) => p.hand.length === 0)).toBe(true);
    }
  });
});
