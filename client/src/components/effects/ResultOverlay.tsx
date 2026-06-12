import { kickMultiplier } from '@ddz/shared';
import type { GameController } from '../../game/controllerTypes';
import { useGameStore } from '../../store/gameStore';
import { CardFace } from '../CardFace';

export function ResultOverlay({ controller }: { controller: GameController }) {
  const view = useGameStore((s) => s.view);
  const seatMeta = useGameStore((s) => s.seatMeta);
  if (!view || view.phase !== 'ended' || !view.winner || !view.scores) return null;

  const me = view.players[view.mySeat]!;
  const won = (view.winner === 'landlord') === (me.role === 'landlord');

  return (
    <div className="overlay">
      <div className={`result-card ${won ? 'win' : 'lose'}`}>
        <h1>{won ? '🎉 胜利！' : '😢 失败'}</h1>
        <p className="result-sub">
          {view.winner === 'landlord' ? '地主获胜' : '农民获胜'}
          {view.spring === 'spring' && ' · 春天 ×2'}
          {view.spring === 'antiSpring' && ' · 反春 ×2'}
          {' · '}底分 {view.baseScore} × 倍数 {view.globalMultiplier}
        </p>
        <ul className="score-list">
          {view.players.map((p) => {
            const mult = kickMultiplier(p.kicked, p.counterKicked);
            const delta = view.scores![p.seat] ?? 0;
            return (
              <li key={p.seat}>
                <span>
                  {p.role === 'landlord' ? '👑' : '👨‍🌾'} {seatMeta[p.seat]?.nickname ?? `玩家${p.seat + 1}`}
                  {mult > 1 && <i className="tag tag-red">踹×{mult}</i>}
                </span>
                <b className={delta >= 0 ? 'plus' : 'minus'}>
                  {delta >= 0 ? '+' : ''}
                  {delta}
                </b>
              </li>
            );
          })}
        </ul>
        {view.allHands && (
          <div className="remaining-hands">
            {view.allHands.map((hand, seat) =>
              seat !== view.mySeat && hand.length > 0 ? (
                <div key={seat} className="remaining-row">
                  <span>{seatMeta[seat]?.nickname}</span>
                  <div className="remaining-cards">
                    {hand.map((c) => (
                      <CardFace key={c.id} card={c} className="mini-card" />
                    ))}
                  </div>
                </div>
              ) : null,
            )}
          </div>
        )}
        <div className="result-actions">
          <button className="btn btn-gold" onClick={() => controller.playAgain()}>
            再来一局
          </button>
          <button className="btn btn-plain" onClick={() => controller.leave()}>
            返回大厅
          </button>
        </div>
      </div>
    </div>
  );
}
