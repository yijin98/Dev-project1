/**
 * Headless end-to-end smoke test: connects as one human, fills the room with
 * two server bots, then drives the human seat with the shared AI until the
 * game ends. Run with the server up:  npx tsx server/scripts/smoke.ts
 */
import { io } from 'socket.io-client';
import { decideAction } from '@ddz/shared';
import type { Ack, GameEvent, PlayerViewState } from '@ddz/shared';

const URL = process.env.SMOKE_URL ?? 'http://localhost:3001';
const socket = io(URL, { transports: ['websocket'] });

const ackLog = (label: string) => (r: Ack<unknown>) => {
  if (!r.ok) console.error(`[smoke] ${label} rejected:`, r.error);
};

let acting = false;
let lastVersion = -1;

socket.on('connect', () => {
  socket.emit('session:hello', { nickname: '冒烟测试员' }, (hello) => {
    console.log('[smoke] hello ok, playerId =', hello.playerId);
    socket.emit('room:create', (ack) => {
      if (!ack.ok || !ack.data) throw new Error(`room:create failed: ${ack.error}`);
      console.log('[smoke] room created:', ack.data.roomCode);
      socket.emit('room:addBot');
      socket.emit('room:addBot');
      socket.emit('room:ready', { ready: true });
    });
  });
});

socket.on('game:update', ({ view, events }: { view: PlayerViewState; events: GameEvent[] }) => {
  for (const e of events) {
    if (e.type === 'landlord') console.log(`[smoke] seat ${e.seat} is landlord (base ${e.baseScore})`);
    if (e.type === 'bombPlayed') console.log(`[smoke] ${e.rocket ? 'rocket' : 'bomb'} from seat ${e.seat}`);
    if (e.type === 'ended') {
      console.log(`[smoke] GAME ENDED: winner=${e.winner} scores=${JSON.stringify(e.scores)}`);
      console.log('[smoke] OK');
      process.exit(0);
    }
  }
  if (view.phase === 'ended' || view.stateVersion === lastVersion) return;
  const myTurn =
    view.phase === 'counterKick'
      ? view.landlordSeat === view.mySeat && view.counterKickQueue.length > 0
      : view.currentSeat === view.mySeat;
  if (!myTurn || acting) return;
  acting = true;
  lastVersion = view.stateVersion;
  const action = decideAction(view);
  const done = (r: Ack<unknown>) => {
    acting = false;
    ackLog(action.type)(r);
  };
  if (action.type === 'bid') socket.emit('game:bid', { value: action.value }, done);
  else if (action.type === 'counterKick')
    socket.emit('game:counterKick', { targetSeat: action.targetSeat, counter: action.counter }, done);
  else if (action.type === 'play') socket.emit('game:play', { cardIds: action.cardIds }, done);
  else socket.emit('game:pass', done);
});

socket.on('connect_error', (e) => {
  console.error('[smoke] connect_error', e.message);
  process.exit(1);
});

setTimeout(() => {
  console.error('[smoke] TIMEOUT: game did not finish in 110s');
  process.exit(1);
}, 110_000);
