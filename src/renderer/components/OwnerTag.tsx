import { Crown } from 'lucide-react';
import { useOwner } from '../social/OwnerProvider';

/** Корона создателя и титул, который он выдал. Если нечего показывать, ничего не рисуем. */
export function OwnerTag(props: { uid: string }): JSX.Element | null {
  const tag = useOwner().tagOf(props.uid);
  if (!tag) return null;
  return (
    <span
      className={`owner-tag${tag.crown ? ' crown' : ''}`}
      title={tag.crown ? 'Создатель лаунчера' : 'Титул'}
    >
      {tag.crown && <Crown size={12} />}
      {tag.title ?? (tag.crown ? 'создатель' : '')}
    </span>
  );
}
