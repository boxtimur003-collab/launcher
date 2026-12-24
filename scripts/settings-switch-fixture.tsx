import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {Image,Volume2} from 'lucide-react';
import {SettingSwitch} from '../src/renderer/components/SettingSwitch';
import {DecorationSettings} from '../src/renderer/components/DecorationSettings';
import {getDecorationChoice,getFxSpeed,setDecorationChoice,setFxSpeed} from '../src/renderer/bubblePreference';
import {AdminBadge} from '../src/renderer/components/AdminBadge';

const tcH=React.createElement,te=React;
// Browser runner appends the exact TcNativeSwitch function from the integrated web bundle.
declare function TcNativeSwitch(props:{label:string;hint?:string;icon?:string;checked:boolean;disabled?:boolean;onChange:(checked:boolean)=>void}):JSX.Element;
const checks:string[]=[];
const root=createRoot(document.getElementById('root')!);
function assert(pass:boolean,label:string){if(!pass)throw Error(label);checks.push(label);}
function Example({disabled=false}:{disabled?:boolean}){
  const [native,setNative]=useState(false),[web,setWeb]=useState(false);
  return <div className="settings"><section data-case="native"><SettingSwitch icon={Image} label="Очень длинная подпись настройки отображения" hint="Дополнительное объяснение без перекрывающихся строк." checked={native} disabled={disabled} onChange={setNative}/></section>
  <section data-case="web"><TcNativeSwitch icon="audio-lines" label="Плавные анимации" hint="Системное оформление" checked={web} disabled={disabled} onChange={setWeb}/></section>
  <section data-case="native-fallback"><SettingSwitch label="Резервная настройка" checked={false} onChange={()=>undefined}/></section>
  <section data-case="native-sound"><SettingSwitch icon={Volume2} label="Звук сообщений" checked={false} onChange={()=>undefined}/></section>
  <section data-case="web-fallback"><TcNativeSwitch label="Резервная настройка" checked={false} onChange={()=>undefined}/></section>
  <section data-case="web-holiday"><TcNativeSwitch icon="lightbulb" label="Новогодняя гирлянда" checked={false} onChange={()=>undefined}/></section>
  <DecorationSettings style="winter"/><span data-case="admin"><AdminBadge/></span>
  <canvas className="style-fx"/></div>;
}
void tcH;void te; // lexical bindings consumed by appended web component
function render(disabled=false){flushSync(()=>root.render(<Example key={disabled?'disabled':'enabled'} disabled={disabled}/>));}
function inputs(which:string){const label=document.querySelector<HTMLElement>('[data-case="'+which+'"] .setting-switch')!;return {label,input:label.querySelector<HTMLInputElement>('input')!,copy:label.querySelector<HTMLElement>('.setting-switch-copy')!};}

try{
 const original=localStorage.getItem('timor.fx.bubbleOverride');
 localStorage.setItem('timor.fx.bubbleOverride','on');localStorage.removeItem('timor.fx.choiceByStyle');
 assert(getDecorationChoice('winter')==='bubbles','legacy bubble choice inherited');
 setDecorationChoice('winter','snow');setFxSpeed('winter',1.2);
 assert(getDecorationChoice('winter')==='snow'&&getDecorationChoice('neon')==='bubbles','theme preferences independent');
 assert(getFxSpeed('winter')===1.2,'speed preserved');
 for(const theme of ['dark','light']){
  document.documentElement.dataset.theme=theme;document.documentElement.dataset.style='neon';render();
  for(const which of ['native','web']){
   const {label,input,copy}=inputs(which),r=label.getBoundingClientRect(),i=input.getBoundingClientRect(),c=copy.getBoundingClientRect();
   assert(r.height>=44&&Math.round(i.width)===44&&Math.round(i.height)===26,'44px touch target '+theme+' '+which);
   assert(c.right+4<=i.left&&i.right<=r.right&&c.left>=r.left,'inline instead of stacked '+theme+' '+which);
   const glyph=label.querySelector<HTMLElement>('.setting-switch-icon')!,detail=label.querySelector<HTMLElement>('.setting-switch-detail')!,g=glyph.getBoundingClientRect(),d=detail.getBoundingClientRect();
   assert(glyph.getAttribute('aria-hidden')==='true'&&!!glyph.querySelector('svg')&&getComputedStyle(glyph).pointerEvents==='none','decorative accessible glyph '+theme+' '+which);
   assert(g.width>=26&&g.width<=30&&g.height===g.width&&d.left>=g.right+5&&d.right<=c.right&&g.left>=r.left,'icon label and switch remain nonoverlapping '+theme+' '+which);
   assert(input.type==='checkbox'&&input.getAttribute('role')==='switch'&&!!document.getElementById(input.getAttribute('aria-labelledby')!),'native labelled checkbox '+theme+' '+which);
   const desc=input.getAttribute('aria-describedby');assert(!!desc&&!!document.getElementById(desc),'labelled description '+which);
   flushSync(()=>label.click());assert(input.checked,'whole label toggles '+theme+' '+which);
   flushSync(()=>label.click());assert(!input.checked,'whole label toggles back '+theme+' '+which);
  }
  for(const which of ['native-fallback','native-sound','web-fallback','web-holiday']){
   const {label,input}=inputs(which),glyph=label.querySelector('.setting-switch-icon svg');assert(!!glyph,'explicit or fallback icon '+theme+' '+which);
   assert(input.getAttribute('aria-labelledby')!==null,'fallback keeps accessible name '+which);
  }
  const shape=(key:string)=>inputs(key).label.querySelector('.setting-switch-icon svg')!.innerHTML;
  assert(shape('native')!==shape('native-sound')&&shape('web')!==shape('web-holiday'),'meaningful pictograms distinct '+theme);
  assert(getComputedStyle(document.querySelector('.style-fx')!).visibility==='hidden','decor does not paint over settings '+theme);
  assert(getComputedStyle(document.querySelector('.settings-admin-badge')!).color!==getComputedStyle(document.querySelector('.setting-switch-label')!).color,'admin badge distinct '+theme);
  const selector=document.querySelector<HTMLButtonElement>('[aria-label="Фон чата"]')!;
  const selectChat=(label:string)=>{flushSync(()=>selector.click());flushSync(()=>{Array.from(document.querySelectorAll<HTMLElement>('[role=option]')).find(e=>e.textContent===label)!.click();});};
  selectChat('Пузыри');assert(selector.textContent==='Пузыри','chat background selected');
  const live=document.querySelector<HTMLElement>('.setting-decoration .setting-switch')!;
  const liveInput=live.querySelector<HTMLInputElement>('input')!;
  if(liveInput.checked)flushSync(()=>live.click());
  selectChat('Без фона');
  assert(selector.textContent==='Без фона'&&getDecorationChoice('winter')==='snow'&&getDecorationChoice('neon')==='bubbles','chat background independent of legacy choice');
  assert(document.documentElement.dataset.style==='neon','decor not theme palette');
  assert(!document.querySelector('.effect-speed-slider'),'speed hidden when both effects off');
  selectChat('Пузыри');
  assert(getFxSpeed('winter')===1.2&&!!document.querySelector('.effect-speed-slider'),'speed retained for active bubbles');
  render(true);
  for(const which of ['native','web']){const {label,input}=inputs(which);flushSync(()=>label.click());assert(input.disabled&&!input.checked,'disabled control cannot change '+which);}
  render();
 }
 if(original===null)localStorage.removeItem('timor.fx.bubbleOverride');else localStorage.setItem('timor.fx.bubbleOverride',original);
 inputs('native').input.focus();document.getElementById('results')!.textContent=JSON.stringify({pass:true,width:innerWidth,height:innerHeight,checks:checks.length});
}catch(e){document.getElementById('results')!.textContent=JSON.stringify({pass:false,width:innerWidth,height:innerHeight,error:(e as Error).message,checks});}
