import { Crown } from 'lucide-react';
import { useOwner } from '../social/OwnerProvider';
import { OwnerTag } from './OwnerTag';

/** Ник игрока: у создателя корона, свой цвет и анимация, у остальных, если есть, титул. */
export function OwnerName(props: { uid: string; name: string; tag?: boolean }): JSX.Element {
  const O = useOwner();
  const mine = O.data.uid !== null && O.data.uid === props.uid;
  const st = mine ? O.data.nickStyle : null;
  return (
    <>
      {mine && <Crown size={13} className="owner-crown" />}
      <b
        className={st && st.anim !== 'none' ? `owner-nick anim-${st.anim}` : undefined}
        style={st ? ({ color: st.color, '--nick': st.color } as React.CSSProperties) : undefined}
      >
        {props.name}
      </b>
      {props.tag !== false && <OwnerTag uid={props.uid} />}
    </>
  );
}
