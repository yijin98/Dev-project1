import { useGameStore } from '../store/gameStore';
import { CardFace } from './CardFace';

/** Face-down stack with a remaining-count chip for an opponent seat. */
export function OpponentHand({ seat }: { seat: number }) {
  const view = useGameStore((s) => s.view);
  if (!view) return null;
  const count = view.players[seat]?.handCount ?? 0;
  const shown = Math.min(count, 6);
  return (
    <div className="opp-hand">
      {Array.from({ length: shown }).map((_, i) => (
        <CardFace key={i} faceDown className="opp-card" style={{ transform: `translateX(${i * 12}px)` }} />
      ))}
      <span className="opp-count">{count}</span>
    </div>
  );
}
