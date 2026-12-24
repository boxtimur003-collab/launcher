import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {SettingSwitch} from '../src/renderer/components/SettingSwitch';
import {DecorationSettings} from '../src/renderer/components/DecorationSettings';
import {getDecorationChoice,getFxSpeed,setDecorationChoice,setFxSpeed} from '../src/renderer/bubblePreference';
import {AdminBadge} from '../src/renderer/components/AdminBadge';

const tcH=React.createElement,te=React;
// Browser runner appends the exact TcNativeSwitch function from the integrated web bundle.
declare function TcNativeSwitch(props:{label:string;hint?:string;checked:boolean;disabled?:boolean;onChange:(checked:boolean)=>void}):JSX.Element;
const checks:string[]=[];
const root=createRoot(document.getElementById('root')!);
function assert(pass:boolean,label:string){if(!pass)throw Error(label);checks.push(label);}
function Example({disabled=false}:{disabled?:boolean}){
  const [native,setNative]=useState(false),[web,setWeb]=useState(false);
  return <div className="settings"><section data-case="native"><SettingSwitch label="Очень длинная подпись настройки отображения" hint="Дополнительное объяснение без перекрывающихся строк." checked={native} disabled={disabled} onChange={setNative}/></section>
  <section data-case="web"><TcNativeSwitch label="Плавные анимации" hint="Системное оформление" checked={web} disabled={disabled} onChange={setWeb}/></section>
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
   assert(input.type==='checkbox'&&input.getAttribute('role')==='switch'&&!!document.getElementById(input.getAttribute('aria-labelledby')!),'native labelled checkbox '+theme+' '+which);
   const desc=input.getAttribute('aria-describedby');assert(!!desc&&!!document.getElementById(desc),'labelled description '+which);
   flushSync(()=>label.click());assert(input.checked,'whole label toggles '+theme+' '+which);
   flushSync(()=>label.click());assert(!input.checked,'whole label toggles back '+theme+' '+which);
  }
  assert(getComputedStyle(document.querySelector('.style-fx')!).visibility==='hidden','decor does not paint over settings '+theme);
  assert(getComputedStyle(document.querySelector('.settings-admin-badge')!).color!==getComputedStyle(document.querySelector('.setting-switch-label')!).color,'admin badge distinct '+theme);
  const selector=document.querySelector<HTMLSelectElement>('[aria-label="Декоративный эффект"]')!;
  assert(selector.value==='snow','selected effect remembered');
  flushSync(()=>{selector.value='off';selector.dispatchEvent(new Event('change',{bubbles:true}));});
  assert(getDecorationChoice('winter')==='off'&&getDecorationChoice('neon')==='bubbles','off applies only selected theme');
  assert(document.documentElement.dataset.style==='neon','decor not theme palette');
  assert(!document.querySelector('.effect-speed-slider'),'speed hidden when effect off');
  flushSync(()=>{selector.value='snow';selector.dispatchEvent(new Event('change',{bubbles:true}));});
  assert(getDecorationChoice('winter')==='snow'&&getFxSpeed('winter')===1.2,'speed restored after effect off');
  render(true);
  for(const which of ['native','web']){const {label,input}=inputs(which);flushSync(()=>label.click());assert(input.disabled&&!input.checked,'disabled control cannot change '+which);}
  render();
 }
 if(original===null)localStorage.removeItem('timor.fx.bubbleOverride');else localStorage.setItem('timor.fx.bubbleOverride',original);
 inputs('native').input.focus();document.getElementById('results')!.textContent=JSON.stringify({pass:true,width:innerWidth,height:innerHeight,checks:checks.length});
}catch(e){document.getElementById('results')!.textContent=JSON.stringify({pass:false,width:innerWidth,height:innerHeight,error:(e as Error).message,checks});}
