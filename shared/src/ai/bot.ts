import { Card, rankCounts } from '../cards.js';
import type { BidValue, GameAction, PlayerViewState } from '../game.js';
import { Pattern, findAllBeats } from '../patterns.js';
import { decomposeHand, handStrength } from './decompose.js';
import { breaksBomb, enemyMinHandCount, isFarmerPartner, lastPlayPattern } from './heuristics.js';

/** Choose a bid given the legal options. */
export function decideBid(hand: Card[], options: BidValue[]): BidValue {
  const strength = handStrength(hand);
  if (options.includes('full') && options.includes('half')) {
    // opening bid
    if (strength >= 14) return 'full';
    if (strength >= 9) return 'half';
    return 'pass';
  }
  if (options.includes('full')) {
    // someone called half; grabbing needs a clearly strong hand
    if (strength >= 16) return 'full';
  }
  if (options.includes('kick')) {
    // confident defensive hand doubles against the landlord
    if (strength >= 11) return 'kick';
  }
  return 'pass';
}

/** Landlord decides whether to counter-kick (反踹) a kicker. */
export function decideCounterKick(hand: Card[]): boolean {
  return handStrength(hand) >= 16;
}

/**
 * Decide the bot's move for the current view. Must only be called when it is
 * the bot's turn. Returns a GameAction the engine will accept.
 */
export function decideAction(view: PlayerViewState): GameAction {
  const seat = view.mySeat;
  if (view.phase === 'bidding') {
    return { type: 'bid', seat, value: decideBid(view.myHand, view.myBidOptions) };
  }
  if (view.phase === 'counterKick') {
    const target = view.counterKickQueue[0]!;
    return { type: 'counterKick', seat, targetSeat: target, counter: decideCounterKick(view.myHand) };
  }
  if (view.phase !== 'playing') throw new Error(`bot cannot act in phase ${view.phase}`);

  const toBeat = view.lastPlay && view.lastPlay.seat !== seat ? lastPlayPattern(view) : null;
  if (!toBeat) {
    return { type: 'play', seat, cardIds: decideLead(view).cards.map((c) => c.id) };
  }
  const follow = decideFollow(view, toBeat);
  if (!follow) return { type: 'pass', seat };
  return { type: 'play', seat, cardIds: follow.cards.map((c) => c.id) };
}

function decideLead(view: PlayerViewState): Pattern {
  const hand = view.myHand;
  const combos = decomposeHand(hand);
  const normal = combos.filter((c) => c.type !== 'bomb' && c.type !== 'rocket');
  const assets = combos.filter((c) => c.type === 'bomb' || c.type === 'rocket');

  // one combo left: play it and win
  if (combos.length === 1) return combos[0]!;

  // two combos with a bomb/rocket asset: lead the normal one, keep the asset
  if (combos.length === 2 && assets.length === 1 && normal.length === 1) return normal[0]!;

  const enemyLow = enemyMinHandCount(view) <= 2;
  // attach kickers: merge a low loose single/pair into a triple lead
  const sorted = [...normal].sort((a, b) => a.mainRank - b.mainRank);
  let lead = sorted[0] ?? assets[0]!;

  if (enemyLow && lead.type === 'single' && sorted.length > 1) {
    // don't feed an enemy with 1-2 cards a small single
    const nonSingle = sorted.find((c) => c.type !== 'single');
    if (nonSingle) lead = nonSingle;
    else lead = sorted[sorted.length - 1]!; // biggest single instead
  }

  if (lead.type === 'triple') {
    const loose = sorted.filter((c) => c !== lead);
    const single = loose.find((c) => c.type === 'single' && c.mainRank < 15);
    const pair = loose.find((c) => c.type === 'pair' && c.mainRank < 15);
    if (single) {
      return { type: 'tripleSingle', mainRank: lead.mainRank, length: 1, cards: [...lead.cards, ...single.cards] };
    }
    if (pair) {
      return { type: 'triplePair', mainRank: lead.mainRank, length: 1, cards: [...lead.cards, ...pair.cards] };
    }
  }
  return lead;
}

function decideFollow(view: PlayerViewState, toBeat: Pattern): Pattern | null {
  const seat = view.mySeat;
  const hand = view.myHand;
  const options = findAllBeats(hand, toBeat);
  if (options.length === 0) return null;

  // winning move: anything that empties the hand
  const winning = options.find((o) => o.cards.length === hand.length);
  if (winning) return winning;

  const partnerPlayed = view.lastPlay ? isFarmerPartner(view, seat, view.lastPlay.seat) : false;
  if (partnerPlayed && toBeat.mainRank >= 11) {
    // partner already holds the table with a decent card — let it ride
    return null;
  }

  const counts = rankCounts(hand);
  const normal = options.filter(
    (o) => o.type !== 'bomb' && o.type !== 'rocket' && !breaksBomb(o, counts),
  );
  const enemyLow = enemyMinHandCount(view);

  if (normal.length > 0) {
    if (partnerPlayed) {
      // beat partner only with spare small cards
      const cheap = normal.find((o) => o.mainRank <= 10);
      return cheap ?? null;
    }
    return normal[0]!;
  }

  // only bombs (or bomb-breaking plays) remain: spend them when it matters
  const bombs = options.filter((o) => o.type === 'bomb' || o.type === 'rocket');
  if (bombs.length > 0 && !partnerPlayed && (enemyLow <= 6 || hand.length <= 8)) {
    return bombs[0]!;
  }
  return null;
}
