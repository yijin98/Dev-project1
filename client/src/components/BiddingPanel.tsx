import type { BidValue } from '@ddz/shared';
import type { GameController } from '../game/controllerTypes';
import { useGameStore } from '../store/gameStore';

const BID_LABEL: Record<BidValue, string> = {
  half: '叫一半',
  full: '叫满',
  pass: '不叫',
  kick: '踹！×2',
};

/** Bid buttons during bidding, counter-kick buttons for the landlord. */
export function BiddingPanel({ controller }: { controller: GameController }) {
  const view = useGameStore((s) => s.view);
  const seatMeta = useGameStore((s) => s.seatMeta);
  if (!view) return null;

  if (view.phase === 'bidding' && view.myBidOptions.length > 0) {
    return (
      <div className="action-panel">
        {view.myBidOptions.map((opt) => (
          <button
            key={opt}
            className={`btn ${opt === 'full' ? 'btn-gold' : opt === 'kick' ? 'btn-red' : 'btn-plain'}`}
            onClick={() => controller.bid(opt)}
          >
            {BID_LABEL[opt]}
          </button>
        ))}
      </div>
    );
  }

  if (view.phase === 'counterKick' && view.landlordSeat === view.mySeat && view.counterKickQueue.length > 0) {
    const target = view.counterKickQueue[0]!;
    const name = seatMeta[target]?.nickname ?? `玩家${target + 1}`;
    return (
      <div className="action-panel">
        <span className="panel-hint">{name} 踹了你</span>
        <button className="btn btn-red" onClick={() => controller.counterKick(target, true)}>
          反踹！×4
        </button>
        <button className="btn btn-plain" onClick={() => controller.counterKick(target, false)}>
          不反
        </button>
      </div>
    );
  }

  return null;
}
