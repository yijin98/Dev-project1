import { useMemo } from 'react';
import {
  PATTERN_NAMES,
  beats,
  decomposeHand,
  findAllBeats,
  lastPlayPattern,
  selectPattern,
} from '@ddz/shared';
import type { GameController } from '../game/controllerTypes';
import { useGameStore } from '../store/gameStore';

/** 出牌 / 不要 / 提示 buttons while it is the local player's turn. */
export function ActionBar({ controller }: { controller: GameController }) {
  const view = useGameStore((s) => s.view);
  const selected = useGameStore((s) => s.selected);
  const setSelected = useGameStore((s) => s.setSelected);
  const showToast = useGameStore((s) => s.showToast);

  const myTurn = view?.phase === 'playing' && view.currentSeat === view.mySeat;

  const toBeat = useMemo(() => {
    if (!view || !myTurn) return null;
    return view.lastPlay && view.lastPlay.seat !== view.mySeat ? lastPlayPattern(view) : null;
  }, [view, myTurn]);

  const selectedPattern = useMemo(() => {
    if (!view || selected.length === 0) return null;
    const cards = view.myHand.filter((c) => selected.includes(c.id));
    return selectPattern(cards, toBeat);
  }, [view, selected, toBeat]);

  if (!view || !myTurn) return null;

  const canPlay =
    selectedPattern !== null && (toBeat === null || beats(selectedPattern, toBeat));

  const hint = () => {
    if (toBeat) {
      const options = findAllBeats(view.myHand, toBeat);
      if (options.length === 0) {
        showToast('没有能大过的牌');
        setSelected([]);
        return;
      }
      setSelected(options[0]!.cards.map((c) => c.id));
    } else {
      const combos = decomposeHand(view.myHand);
      const normal = combos.filter((c) => c.type !== 'bomb' && c.type !== 'rocket');
      const pick = normal.sort((a, b) => a.mainRank - b.mainRank)[0] ?? combos[0]!;
      setSelected(pick.cards.map((c) => c.id));
    }
  };

  return (
    <div className="action-panel">
      {selectedPattern && canPlay && (
        <span className="panel-hint pattern-name">{PATTERN_NAMES[selectedPattern.type]}</span>
      )}
      <button className="btn btn-plain" onClick={hint}>
        提示
      </button>
      {view.canPass && (
        <button className="btn btn-plain" onClick={() => controller.pass()}>
          不要
        </button>
      )}
      <button
        className="btn btn-gold"
        disabled={!canPlay}
        onClick={() => controller.play(selected)}
      >
        出牌
      </button>
    </div>
  );
}
