import type { StyleName } from '../../shared/types';
import { useEffectsMotionAllowed, useFxSpeed } from '../bubblePreference';

/** Hidden on static styles and when motion is disabled. Previews/cards are left intact. */
export function EffectSpeedSlider({ style, active }: { style: StyleName; active: boolean }): JSX.Element | null {
  const [speed, setSpeed] = useFxSpeed(style);
  const motionAllowed = useEffectsMotionAllowed();
  if (!active || !motionAllowed) return null;
  return <label className="effect-speed-slider">
    <span><b>Скорость эффекта</b><output>{speed.toFixed(1)}×</output></span>
    <input type="range" min={0.5} max={1.5} step={0.1} value={speed}
      aria-label="Скорость эффекта" onChange={e => setSpeed(Number(e.target.value))} />
    <small>Только для выбранной темы</small>
  </label>;
}
