import { RANK_LABEL, SUIT_SYMBOL, type Card } from '../shared/game';

interface Props {
  card: Card | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  dim?: boolean;
  highlight?: boolean;
  tag?: string;
  onClick?: () => void;
}

export function CardView({ card, size = 'md', dim, highlight, tag, onClick }: Props) {
  const red = card && (card.suit === 'H' || card.suit === 'D');
  const cls = ['card', `card-${size}`, card ? 'face' : 'back', red ? 'red' : '', dim ? 'dim' : '', highlight ? 'hl' : '']
    .filter(Boolean)
    .join(' ');
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag className={cls} onClick={onClick} type={onClick ? 'button' : undefined}>
      {card ? (
        <>
          <span className="corner tl">
            {RANK_LABEL[card.rank]}
            <br />
            {SUIT_SYMBOL[card.suit]}
          </span>
          <span className="pip">{SUIT_SYMBOL[card.suit]}</span>
          <span className="corner br">
            {RANK_LABEL[card.rank]}
            <br />
            {SUIT_SYMBOL[card.suit]}
          </span>
        </>
      ) : (
        <span className="back-art" />
      )}
      {tag && <span className="card-tag">{tag}</span>}
    </Tag>
  );
}
