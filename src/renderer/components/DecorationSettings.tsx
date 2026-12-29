import {styleFx,type StyleFxKind} from '../../shared/styles';
import type {StyleName} from '../../shared/types';
import {CHAT_BACKGROUND_CHOICES,type ChatBackground} from '../../../web/assets/decor-preferences.mjs';
import {useEffectsMotionAllowed,useChatBackground,useChatFast,useLiveWallpaper,useFxEconomy} from '../bubblePreference';
import {EffectSpeedSlider} from './EffectSpeedSlider';
import {useLiveLandscape} from '../liveLandscape';
import {BubbleHint} from './BubbleHint';
import {ThemedSelect} from './ThemedSelect';
import {SettingSwitch} from './SettingSwitch';
import {Zap,Sparkles,BatteryLow,Trees} from 'lucide-react';

const LABELS:Record<ChatBackground,string>={bubbles:'Пузыри',aurora:'Сияние',grid:'Сетка',none:'Без фона',dots:'Точки'};
export function useDecorationKind(style:StyleName):StyleFxKind{
  const [live]=useLiveWallpaper(style);return live?styleFx(style):null;
}
export function DecorationSettings({style,motion=true,nativeSelect=false}:{style:StyleName;motion?:boolean;nativeSelect?:boolean}):JSX.Element{
  const [live,setLive]=useLiveWallpaper(style);
  const [landscape,setLandscape]=useLiveLandscape();
  const [wall,setWall]=useChatBackground(style);
  const [fast,setFast]=useChatFast(style);
  const [economy,setEconomy]=useFxEconomy();
  const native=styleFx(style),motionAllowed=useEffectsMotionAllowed()&&motion;
  return <div className="setting-decoration">
    <SettingSwitch icon={Trees} label="Живой пейзаж" hint="Ветки на ветру. Нужен рисованный фон. Частицы темы временно скрыты." checked={landscape} onChange={setLandscape}/>
    {native&&<SettingSwitch icon={Sparkles} label="Частицы темы" hint="Родные эффекты выбранной темы. Не меняют фон чата." checked={live} onChange={setLive}/>}
    <div className="setting-decoration-picker themed-decoration-picker">
      <span className="setting-switch-copy"><span className="setting-switch-label">Фон чата</span>
      <small>Независимо от выбранной темы.</small></span>
      {nativeSelect?<select aria-label="Фон чата" value={wall} onChange={e=>setWall(e.target.value as ChatBackground)}>
        {CHAT_BACKGROUND_CHOICES.map(value=><option key={value} value={value}>{LABELS[value]}</option>)}
      </select>:<ThemedSelect choices={CHAT_BACKGROUND_CHOICES.map(value=>({value,label:LABELS[value]}))} label="Фон чата" value={wall} onChange={setWall}/>}
    </div>
    {!motionAllowed&&(native&&live||wall==='bubbles')&&<small className="muted">Анимации отключены настройкой. Выбор сохранён.</small>}
    <EffectSpeedSlider style={style} active={motionAllowed&&!!(native&&live||wall==='bubbles')}/>
    {wall==='bubbles'&&<SettingSwitch icon={Zap} label="Быстрые пузыри"
      hint="Более резкая реакция на курсор и короткая пауза." checked={fast} onChange={setFast}/>}
    <SettingSwitch icon={BatteryLow} label="Экономия эффектов" hint="Меньше частиц и кадров. На слабых устройствах экономия включается автоматически. Звонки и игра не замедляются." checked={economy} onChange={setEconomy}/>
    <BubbleHint active={motionAllowed&&wall==='bubbles'}/>
  </div>;
}
