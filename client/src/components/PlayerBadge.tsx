import { useEffect, useState } from 'react';
import { useGameStore } from '../store/gameStore';

export function PlayerBadge({ seat }: { seat: number }) {
  const view = useGameStore((s) => s.view);
  const meta = useGameStore((s) => s.seatMeta[seat]);
  const bubble = useGameStore((s) => s.bubbles[seat]);
  const deadline = useGameStore((s) => s.deadline);
  const player = view?.players[seat];
  if (!view || !player) return null;

  const isLandlord = view.landlordSeat === seat;
  const isTurn =
    view.phase !== 'ended' &&
    (view.phase === 'counterKick' ? view.landlordSeat === seat : view.currentSeat === seat);
  const kickMult = player.kicked ? (player.counterKicked ? 4 : 2) : 0;
  const conn = meta?.connection ?? 'connected';

  return (
    <div className={`badge ${isTurn ? 'turn' : ''}`}>
      <div className="badge-avatar">
        <span>{meta?.isBot || conn === 'bot' ? '🤖' : '🧑'}</span>
        {isLandlord && (
          <span className="crown" key={`crown-${view.landlordSeat}`}>
            👑
          </span>
        )}
      </div>
      <div className="badge-info">
        <span className="badge-name">{meta?.nickname ?? `玩家${seat + 1}`}</span>
        <span className="badge-tags">
          {isLandlord && <i className="tag tag-gold">地主</i>}
          {player.role === 'farmer' && <i className="tag tag-green">农民</i>}
          {kickMult > 0 && <i className="tag tag-red">踹×{kickMult}</i>}
          {conn === 'reconnecting' && <i className="tag tag-grey">重连中…</i>}
          {conn === 'bot' && !meta?.isBot && <i className="tag tag-grey">托管</i>}
        </span>
      </div>
      {isTurn && deadline && deadline.seat === seat && <TimerRing until={deadline.at} />}
      {bubble && (
        <div className="bubble" key={bubble.key}>
          {bubble.text}
        </div>
      )}
    </div>
  );
}

function TimerRing({ until }: { until: number }) {
  const [remain, setRemain] = useState(() => Math.max(0, until - Date.now()));
  useEffect(() => {
    const t = setInterval(() => setRemain(Math.max(0, until - Date.now())), 250);
    return () => clearInterval(t);
  }, [until]);
  return <span className="timer">{Math.ceil(remain / 1000)}</span>;
}
