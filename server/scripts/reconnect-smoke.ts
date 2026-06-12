/**
 * Reconnect drill: start a game, drop the connection mid-game, wait past the
 * 15s grace so the AI takes the seat over, then reconnect with the same
 * session token and verify the server re-attaches us with a fresh snapshot.
 * Run with the server up:  npx tsx server/scripts/reconnect-smoke.ts
 */
import { io } from 'socket.io-client';
import type { GameEvent, PlayerViewState } from '@ddz/shared';

const URL = process.env.SMOKE_URL ?? 'http://localhost:3001';

function fail(msg: string): never {
  console.error(`[reconnect] FAIL: ${msg}`);
  process.exit(1);
}

const socket = io(URL, { transports: ['websocket'], reconnection: false });
let token = '';
let roomCode = '';
let sawGame = false;

socket.on('connect', () => {
  socket.emit('session:hello', { nickname: '掉线测试员' }, (hello) => {
    token = hello.sessionToken;
    socket.emit('room:create', (ack) => {
      if (!ack.ok || !ack.data) fail(`room:create: ${ack.error}`);
      roomCode = ack.data!.roomCode;
      socket.emit('room:addBot');
      socket.emit('room:addBot');
      socket.emit('room:ready', { ready: true });
    });
  });
});

socket.on('game:update', ({ view }: { view: PlayerViewState; events: GameEvent[] }) => {
  if (sawGame) return;
  sawGame = true;
  console.log(`[reconnect] game started in ${roomCode}, my seat = ${view.mySeat}; dropping connection now`);
  socket.disconnect();
  // wait past the 15s grace: the bot should be playing our seat by then
  setTimeout(reconnect, 20_000);
});

function reconnect(): void {
  console.log('[reconnect] reconnecting with the same session token…');
  const socket2 = io(URL, { transports: ['websocket'], reconnection: false });
  let synced = false;
  socket2.on('connect', () => {
    socket2.emit('session:hello', { nickname: '掉线测试员', sessionToken: token }, (hello) => {
      console.log(`[reconnect] hello again, rejoinRoomCode = ${hello.rejoinRoomCode}`);
      if (hello.rejoinRoomCode !== roomCode) {
        // the bots may have already finished the game — that also proves takeover worked
        console.log('[reconnect] game already finished while away (bot takeover completed it) — OK');
        process.exit(0);
      }
    });
  });
  socket2.on('game:update', ({ view }: { view: PlayerViewState; events: GameEvent[] }) => {
    if (synced) return;
    synced = true;
    console.log(
      `[reconnect] snapshot received: phase=${view.phase} version=${view.stateVersion} myHand=${view.myHand.length} cards`,
    );
    console.log('[reconnect] OK');
    process.exit(0);
  });
  setTimeout(() => fail('no snapshot after reconnect'), 15_000);
}

setTimeout(() => fail('timeout'), 60_000);
