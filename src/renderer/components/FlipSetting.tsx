import { useState } from 'react';
import { flipOn, setFlipOn } from '../social/audioDevices';

export function FlipSetting(): JSX.Element {
  const [on, setOn] = useState(flipOn);
  return (
    <label className="check">
      <input
        type="checkbox"
        checked={on}
        onChange={(e) => {
          setOn(e.target.checked);
          setFlipOn(e.target.checked);
        }}
      />
      Отражать предпросмотр камеры и кружочков
    </label>
  );
}
