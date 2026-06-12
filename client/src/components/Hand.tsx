import { useGameStore } from '../store/gameStore';
import { CardFace } from './CardFace';

/** The local player's fanned hand with selection and deal animation. */
export function Hand() {
  const view = useGameStore((s) => s.view);
  const selected = useGameStore((s) => s.selected);
  const toggleSelect = useGameStore((s) => s.toggleSelect);
  const dealKey = useGameStore((s) => s.dealKey);
  if (!view) return null;

  const hand = view.myHand;
  const n = hand.length;
  const step = n > 1 ? Math.min(46, 620 / (n - 1)) : 0;
  const interactive = view.phase === 'playing' && view.currentSeat === view.mySeat;

  return (
    <div className="hand" key={dealKey}>
      {hand.map((card, i) => {
        const offset = (i - (n - 1) / 2) * step;
        const rot = n > 1 ? (i - (n - 1) / 2) * 1.1 : 0;
        const isSel = selected.includes(card.id);
        return (
          <CardFace
            key={card.id}
            card={card}
            selected={isSel}
            className={`hand-card deal-in ${interactive || view.phase !== 'playing' ? 'clickable' : ''}`}
            style={{
              transform: `translateX(${offset}px) rotate(${rot}deg) translateY(${isSel ? -26 : 0}px)`,
              zIndex: i,
              ['--i' as string]: i,
            }}
            onClick={() => toggleSelect(card.id)}
          />
        );
      })}
    </div>
  );
}
