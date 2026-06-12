import { useGameStore } from '../store/gameStore';
import { CardFace } from './CardFace';

/** The three bottom cards (底牌): face-down during bidding, revealed after. */
export function BottomCards() {
  const view = useGameStore((s) => s.view);
  if (!view || view.phase === 'ended') return null;
  return (
    <div className="bottom-cards">
      {view.bottom
        ? view.bottom.map((c) => <CardFace key={c.id} card={c} className="bottom-card revealed" />)
        : [0, 1, 2].map((i) => <CardFace key={i} faceDown className="bottom-card" />)}
      <span className="score-hud">
        底分 {view.baseScore} · 倍数 ×{view.globalMultiplier}
      </span>
    </div>
  );
}
