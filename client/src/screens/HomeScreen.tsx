import { useEffect, useState } from 'react';
import { online } from '../game/OnlineController';
import { singlePlayer } from '../game/SinglePlayerController';
import { useGameStore } from '../store/gameStore';
import { usePlayerStore } from '../store/playerStore';

export function HomeScreen() {
  const nickname = usePlayerStore((s) => s.nickname);
  const setNickname = usePlayerStore((s) => s.setNickname);
  const stats = usePlayerStore((s) => s.stats);
  const matchStatus = useGameStore((s) => s.matchStatus);
  const showToast = useGameStore((s) => s.showToast);
  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [matching, setMatching] = useState(false);

  // ?room=XXXXXX deep link from an invite
  useEffect(() => {
    const code = new URLSearchParams(location.search).get('room');
    if (code) {
      setJoinCode(code.toUpperCase());
      setJoining(true);
    }
  }, []);

  const needNickname = (): boolean => {
    if (nickname.trim()) return false;
    showToast('先给自己起个昵称吧');
    return true;
  };

  const winRate = stats.games > 0 ? Math.round((stats.wins / stats.games) * 100) : 0;

  return (
    <div className="home">
      <h1 className="logo">
        欢乐<span>斗地主</span>
      </h1>
      <p className="slogan">叫一半 · 叫满 · 踹 · 反踹 —— 单机 &amp; 在线对战</p>

      <input
        className="nick-input"
        placeholder="输入昵称开始游戏"
        maxLength={12}
        value={nickname}
        onChange={(e) => setNickname(e.target.value)}
      />

      <div className="home-buttons">
        <button
          className="btn btn-gold big"
          onClick={() => {
            if (needNickname()) return;
            singlePlayer.start();
          }}
        >
          🤖 单机对战
        </button>
        <button
          className="btn btn-green big"
          onClick={() => {
            if (needNickname()) return;
            setMatching(true);
            void online.quickMatch();
          }}
        >
          ⚡ 快速匹配
        </button>
        <button
          className="btn btn-blue big"
          onClick={() => {
            if (needNickname()) return;
            void online.createRoom();
          }}
        >
          🏠 创建房间
        </button>
        <button
          className="btn btn-plain big"
          onClick={() => {
            if (needNickname()) return;
            setJoining(true);
          }}
        >
          🔑 加入房间
        </button>
      </div>

      <div className="stats">
        <span>对局 {stats.games}</span>
        <span>胜率 {winRate}%</span>
        <span>积分 {stats.score}</span>
      </div>

      {joining && (
        <div className="overlay" onClick={() => setJoining(false)}>
          <div className="dialog" onClick={(e) => e.stopPropagation()}>
            <h3>加入房间</h3>
            <input
              className="nick-input code-input"
              placeholder="房间号"
              maxLength={6}
              value={joinCode}
              autoFocus
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && joinCode.length === 6 && !needNickname()) {
                  void online.joinRoom(joinCode);
                  setJoining(false);
                }
              }}
            />
            <div className="result-actions">
              <button
                className="btn btn-gold"
                disabled={joinCode.length !== 6}
                onClick={() => {
                  if (needNickname()) return;
                  void online.joinRoom(joinCode);
                  setJoining(false);
                }}
              >
                加入
              </button>
              <button className="btn btn-plain" onClick={() => setJoining(false)}>
                取消
              </button>
            </div>
          </div>
        </div>
      )}

      {matching && (
        <div className="overlay">
          <div className="dialog">
            <h3>正在匹配对手…</h3>
            <p className="match-spinner">🀄</p>
            <p>{matchStatus ? `队列中 ${matchStatus.queued} 人` : '连接中…'}</p>
            <button
              className="btn btn-plain"
              onClick={() => {
                online.cancelMatch();
                setMatching(false);
              }}
            >
              取消匹配
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
