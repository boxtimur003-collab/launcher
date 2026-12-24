import { SwitchCamera } from 'lucide-react';
import { SettingSwitch } from './SettingSwitch';
import { useState } from 'react';
import { flipOn, setFlipOn } from '../social/audioDevices';

export function FlipSetting(): JSX.Element {
  const [on, setOn] = useState(flipOn);
  return <SettingSwitch icon={SwitchCamera} label="Отражать предпросмотр камеры и кружочков" checked={on} onChange={checked=>{setOn(checked);setFlipOn(checked);}}/>;
}
