import { online } from '../game/OnlineController';
import { useGameStore } from '../store/gameStore';

export function RoomScreen() {
  const room = useGameStore((s) => s.room);
  const myPlayerId = useGameStore((s) => s.myPlayerId);
  const showToast = useGameStore((s) => s.showToast);
  if (!room) return null;

  const me = room.players.find((p) => p.playerId === myPlayerId);
  const isHost = room.hostId === myPlayerId;
  const full = room.players.length >= 3;
  const allReady = full && room.players.every((p) => p.ready || p.isBot);

  const copyInvite = async () => {
    const url = `${location.origin}/?room=${room.roomCode}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast('邀请链接已复制');
    } catch {
      showToast(url);
    }
  };

  return (
    <div className="home room-screen">
      <h2>房间号</h2>
      <div className="room-code" onClick={copyInvite} title="点击复制邀请链接">
        {room.roomCode}
      </div>
      <button className="btn btn-blue" onClick={copyInvite}>
        📋 复制邀请链接
      </button>

      <ul className="seat-list">
        {[0, 1, 2].map((seat) => {
          const p = room.players.find((x) => x.seat === seat);
          return (
            <li key={seat} className={p ? 'filled' : 'empty'}>
              {p ? (
                <>
                  <span className="seat-avatar">{p.isBot ? '🤖' : '🧑'}</span>
                  <span className="seat-name">
                    {p.nickname}
                    {p.playerId === myPlayerId && '（我）'}
                    {p.playerId === room.hostId && <i className="tag tag-gold">房主</i>}
                  </span>
                  <span className={`seat-ready ${p.ready || p.isBot ? 'yes' : ''}`}>
                    {p.ready || p.isBot ? '已准备' : '未准备'}
                  </span>
                </>
              ) : (
                <>
                  <span className="seat-avatar">💺</span>
                  <span className="seat-name">等待玩家加入…</span>
                  {isHost && (
                    <button className="btn btn-plain small" onClick={() => online.addBot()}>
                      + 机器人
                    </button>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ul>

      <div className="result-actions">
        {me && !me.isBot && (
          <button
            className={`btn ${me.ready ? 'btn-plain' : 'btn-green'}`}
            onClick={() => online.setReady(!me.ready)}
          >
            {me.ready ? '取消准备' : '✓ 准备'}
          </button>
        )}
        {isHost && (
          <button className="btn btn-gold" disabled={!allReady} onClick={() => online.startGame()}>
            开始游戏
          </button>
        )}
        <button className="btn btn-plain" onClick={() => online.leave()}>
          离开房间
        </button>
      </div>
      {!full && <p className="room-tip">凑满 3 人即可开局，也可以让房主添加机器人补位</p>}
    </div>
  );
}
