import { useGameStore } from '../store/gameStore';
import { CardFace } from './CardFace';

/** Center table: each seat's most recent action in the current trick. */
export function PlayArea() {
  const view = useGameStore((s) => s.view);
  const trick = useGameStore((s) => s.trick);
  if (!view) return null;

  const rel = (seat: number) => (seat - view.mySeat + 3) % 3; // 0 me, 1 next(right), 2 prev(left)
  const posClass = ['trick-bottom', 'trick-right', 'trick-left'];

  return (
    <div className="play-area">
      {Object.entries(trick).map(([seatStr, entry]) => {
        if (!entry) return null;
        const seat = Number(seatStr);
        return (
          <div key={`${seat}-${entry.key}`} className={`trick ${posClass[rel(seat)]} fly-${rel(seat)}`}>
            {entry.cards === null ? (
              <span className="pass-label">不要</span>
            ) : (
              entry.cards.map((c, i) => (
                <CardFace key={c.id} card={c} className="trick-card" style={{ transform: `translateX(${i * 24}px)` }} />
              ))
            )}
          </div>
        );
      })}
    </div>
  );
}
