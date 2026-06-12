import type { Server, Socket } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@ddz/shared';
import { Matchmaker } from './Matchmaker.js';
import { RoomManager } from './RoomManager.js';
import type { GameRoom } from './GameRoom.js';

type GameRoomHandle = GameRoom['handleAction'];
import type { Session } from './sessions.js';
import { SessionStore } from './sessions.js';

type IO = Server<ClientToServerEvents, ServerToClientEvents>;
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

export function setupSocket(io: IO): void {
  const sessions = new SessionStore();
  const rooms = new RoomManager(io);
  const matchmaker = new Matchmaker(io, rooms, sessions);

  io.on('connection', (socket: AppSocket) => {
    let session: Session | null = null;

    const currentRoom = () => (session?.roomCode ? rooms.get(session.roomCode) : undefined);

    socket.on('session:hello', ({ nickname, sessionToken }, ack) => {
      session = sessions.resolve(nickname, sessionToken);
      session.socketId = socket.id;
      const room = currentRoom();
      if (room && room.seatOf(session.playerId) !== -1) {
        socket.join(room.code);
        room.attach(session, socket.id);
        ack({
          sessionToken: session.token,
          playerId: session.playerId,
          rejoinRoomCode: room.started ? room.code : null,
        });
      } else {
        if (session.roomCode) session.roomCode = null;
        ack({ sessionToken: session.token, playerId: session.playerId, rejoinRoomCode: null });
      }
    });

    socket.on('room:create', (ack) => {
      if (!session) return ack({ ok: false, error: '尚未建立会话' });
      leaveCurrent();
      const room = rooms.create();
      socket.join(room.code);
      room.addPlayer(session, socket.id);
      ack({ ok: true, data: { roomCode: room.code } });
    });

    socket.on('room:join', ({ roomCode }, ack) => {
      if (!session) return ack({ ok: false, error: '尚未建立会话' });
      const room = rooms.get(roomCode);
      if (!room) return ack({ ok: false, error: '房间不存在' });
      leaveCurrent(room.code);
      const err = room.addPlayer(session, socket.id);
      if (err) return ack({ ok: false, error: err });
      socket.join(room.code);
      ack({ ok: true, data: { roomCode: room.code } });
    });

    socket.on('room:leave', () => {
      if (!session) return;
      const room = currentRoom();
      if (room) {
        socket.leave(room.code);
        room.removePlayer(session.playerId);
      }
      session.roomCode = null;
    });

    socket.on('room:ready', ({ ready }) => {
      if (!session) return;
      currentRoom()?.setReady(session.playerId, ready);
    });

    socket.on('room:addBot', () => {
      if (!session) return;
      currentRoom()?.addBot(session.playerId);
    });

    socket.on('room:start', (ack) => {
      if (!session) return ack({ ok: false, error: '尚未建立会话' });
      const room = currentRoom();
      if (!room) return ack({ ok: false, error: '不在房间中' });
      const err = room.tryStart(session.playerId);
      ack(err ? { ok: false, error: err } : { ok: true });
    });

    socket.on('room:playAgain', () => {
      if (!session) return;
      currentRoom()?.voteRematch(session.playerId);
    });

    socket.on('match:join', () => {
      if (!session) return;
      leaveCurrent();
      matchmaker.join(session, socket.id);
    });

    socket.on('match:leave', () => {
      if (session) matchmaker.leave(session.playerId);
    });

    const doGameAction = (
      action: Parameters<GameRoomHandle>[1],
      ack: (r: { ok: boolean; error?: string }) => void,
    ): void => {
      if (!session) return ack({ ok: false, error: '尚未建立会话' });
      const room = currentRoom();
      if (!room) return ack({ ok: false, error: '不在对局中' });
      const err = room.handleAction(session.playerId, action);
      ack(err ? { ok: false, error: err } : { ok: true });
    };

    socket.on('game:bid', ({ value }, ack) => doGameAction({ type: 'bid', value }, ack));
    socket.on('game:counterKick', ({ targetSeat, counter }, ack) =>
      doGameAction({ type: 'counterKick', targetSeat, counter }, ack),
    );
    socket.on('game:play', ({ cardIds }, ack) => doGameAction({ type: 'play', cardIds }, ack));
    socket.on('game:pass', (ack) => doGameAction({ type: 'pass' }, ack));

    socket.on('game:syncRequest', () => {
      if (!session) return;
      currentRoom()?.requestSync(session.playerId);
    });

    socket.on('disconnect', () => {
      if (!session) return;
      matchmaker.leave(session.playerId);
      currentRoom()?.onDisconnect(session.playerId);
      if (session.socketId === socket.id) session.socketId = null;
    });

    function leaveCurrent(except?: string): void {
      if (!session?.roomCode || session.roomCode === except) return;
      const room = rooms.get(session.roomCode);
      if (room) {
        socket.leave(room.code);
        room.removePlayer(session.playerId);
      }
      session.roomCode = null;
    }
  });
}
