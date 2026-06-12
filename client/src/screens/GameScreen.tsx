import { useEffect, useState } from 'react';
import { ActionBar } from '../components/ActionBar';
import { BiddingPanel } from '../components/BiddingPanel';
import { BottomCards } from '../components/BottomCards';
import { Hand } from '../components/Hand';
import { OpponentHand } from '../components/OpponentHand';
import { PlayArea } from '../components/PlayArea';
import { PlayerBadge } from '../components/PlayerBadge';
import { PatternBanner } from '../components/effects/PatternBanner';
import { ResultOverlay } from '../components/effects/ResultOverlay';
import { online } from '../game/OnlineController';
import { singlePlayer } from '../game/SinglePlayerController';
import { useGameStore } from '../store/gameStore';

export function GameScreen() {
  const view = useGameStore((s) => s.view);
  const mode = useGameStore((s) => s.mode);
  const shakeKey = useGameStore((s) => s.shakeKey);
  const [shaking, setShaking] = useState(false);

  useEffect(() => {
    if (shakeKey === 0) return;
    setShaking(true);
    const t = setTimeout(() => setShaking(false), 600);
    return () => clearTimeout(t);
  }, [shakeKey]);

  if (!view) return null;
  const controller = mode === 'online' ? online : singlePlayer;
  const rightSeat = (view.mySeat + 1) % 3;
  const leftSeat = (view.mySeat + 2) % 3;

  return (
    <div className={`table ${shaking ? 'shaking' : ''}`}>
      <button className="leave-btn" onClick={() => controller.leave()}>
        ← 退出
      </button>

      <BottomCards />

      <div className="seat seat-left">
        <PlayerBadge seat={leftSeat} />
        <OpponentHand seat={leftSeat} />
      </div>
      <div className="seat seat-right">
        <PlayerBadge seat={rightSeat} />
        <OpponentHand seat={rightSeat} />
      </div>

      <PlayArea />

      <div className="seat seat-bottom">
        <PlayerBadge seat={view.mySeat} />
      </div>
      <Hand />

      <BiddingPanel controller={controller} />
      <ActionBar controller={controller} />
      <PatternBanner />
      <ResultOverlay controller={controller} />
    </div>
  );
}
