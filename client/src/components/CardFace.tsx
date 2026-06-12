import type { Card } from '@ddz/shared';
import { RANK_BIG_JOKER, RANK_SMALL_JOKER, rankName } from '@ddz/shared';
import type { CSSProperties } from 'react';

const SUIT_SYMBOL: Record<string, string> = {
  spades: '♠',
  hearts: '♥',
  clubs: '♣',
  diamonds: '♦',
};

export interface CardFaceProps {
  card?: Card;
  faceDown?: boolean;
  selected?: boolean;
  className?: string;
  style?: CSSProperties;
  onClick?: () => void;
}

export function CardFace({ card, faceDown, selected, className = '', style, onClick }: CardFaceProps) {
  if (faceDown || !card) {
    return <div className={`card card-back ${className}`} style={style} onClick={onClick} />;
  }
  const isJoker = card.rank === RANK_SMALL_JOKER || card.rank === RANK_BIG_JOKER;
  const red = card.suit === 'hearts' || card.suit === 'diamonds' || card.rank === RANK_BIG_JOKER;
  return (
    <div
      className={`card ${red ? 'red' : 'black'} ${selected ? 'selected' : ''} ${className}`}
      style={style}
      onClick={onClick}
    >
      {isJoker ? (
        <span className="card-joker">{card.rank === RANK_BIG_JOKER ? '大王' : '小王'}</span>
      ) : (
        <>
          <span className="card-corner">
            {rankName(card.rank)}
            <em>{SUIT_SYMBOL[card.suit]}</em>
          </span>
          <span className="card-pip">{SUIT_SYMBOL[card.suit]}</span>
        </>
      )}
    </div>
  );
}
