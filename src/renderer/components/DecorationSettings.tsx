import {styleFx,type StyleFxKind} from '../../shared/styles';
import type {StyleName} from '../../shared/types';
import {COMMON_DECOR_CHOICES,resolveDecoration,type NativeDecorChoice} from '../../../web/assets/decor-preferences.mjs';
import {useDecorationChoice,useEffectsMotionAllowed,useFastBubbles} from '../bubblePreference';
import {EffectSpeedSlider} from './EffectSpeedSlider';
import {BubbleHint} from './BubbleHint';
import {SettingSwitch} from './SettingSwitch';
import {Zap} from 'lucide-react';

const LABELS:Record<NativeDecorChoice,string>={native:'Как в теме',off:'Без эффекта',bubbles:'Пузыри',snow:'Снежинки',leaves:'Листья',petals:'Лепестки сакуры',matrix:'Матрица'};
export function useDecorationKind(style:StyleName):StyleFxKind{
  const [choice]=useDecorationChoice(style);
  return resolveDecoration(choice,styleFx(style));
}
export function DecorationSettings({style,motion=true}:{style:StyleName;motion?:boolean}):JSX.Element{
  const [choice,setChoice]=useDecorationChoice(style);
  const effect=resolveDecoration(choice,styleFx(style));
  const [fast,setFast]=useFastBubbles(style);
  const motionAllowed=useEffectsMotionAllowed()&&motion;
  return <div className="setting-decoration">
    <label className="setting-decoration-picker">
      <span className="setting-switch-copy"><span className="setting-switch-label">Декоративный эффект</span>
      <small>Независимо от цветов и рисунка. Запоминается для этой темы.</small></span>
      <select aria-label="Декоративный эффект" value={choice} onChange={e=>setChoice(e.target.value as NativeDecorChoice)}>
        {COMMON_DECOR_CHOICES.map(value=><option key={value} value={value}>{LABELS[value]}</option>)}
      </select>
    </label>
    {!motionAllowed&&effect&&<small className="muted">Анимации отключены настройкой. Выбор сохранён.</small>}
    <EffectSpeedSlider style={style} active={motionAllowed&&!!effect}/>
    {motionAllowed&&effect==='bubbles'&&<SettingSwitch label="Быстрые пузыри" icon={Zap}
      hint="Более резкая реакция и короткая пауза. Только для этой темы."
      checked={fast} onChange={setFast}/>}
    <BubbleHint active={motionAllowed&&effect==='bubbles'}/>
  </div>;
}
