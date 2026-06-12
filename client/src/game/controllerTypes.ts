import type { BidValue } from '@ddz/shared';

/**
 * Common interface the table UI talks to. SinglePlayerController drives the
 * shared engine locally; OnlineController forwards to the server. GameScreen
 * never knows which one it is using.
 */
export interface GameController {
  bid(value: BidValue): void;
  counterKick(targetSeat: number, counter: boolean): void;
  play(cardIds: number[]): void;
  pass(): void;
  playAgain(): void;
  leave(): void;
}
