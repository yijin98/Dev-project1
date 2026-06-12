/**
 * Quick-match drill: three clients join the queue and must all land in the
 * same auto-started game. Run with the server up:
 *   npx tsx server/scripts/match-smoke.ts
 */
import { io } from 'socket.io-client';
import type { GameEvent, PlayerViewState } from '@ddz/shared';

const URL = process.env.SMOKE_URL ?? 'http://localhost:3001';
const seen = new Set<number>();

for (let i = 0; i < 3; i++) {
  const socket = io(URL, { transports: ['websocket'], reconnection: false });
  socket.on('connect', () => {
    socket.emit('session:hello', { nickname: `匹配员${i + 1}` }, () => {
      socket.emit('match:join');
    });
  });
  socket.on('game:update', ({ view }: { view: PlayerViewState; events: GameEvent[] }) => {
    if (!seen.has(view.mySeat)) {
      seen.add(view.mySeat);
      console.log(`[match] client ${i + 1} seated at ${view.mySeat}, phase=${view.phase}`);
      if (seen.size === 3) {
        console.log('[match] all three matched into one game — OK');
        process.exit(0);
      }
    }
  });
}

setTimeout(() => {
  console.error(`[match] FAIL: only ${seen.size}/3 clients got a game`);
  process.exit(1);
}, 15_000);
