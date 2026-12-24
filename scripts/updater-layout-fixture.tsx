import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {UpdateBannerStatus} from '../src/renderer/components/UpdateBannerStatus';
import {ModrinthHitCard} from '../src/renderer/components/ModrinthHitCard';
import type {ModrinthHit,UpdateState} from '../src/shared/types';
const root=createRoot(document.getElementById('root')!);
const checks:string[]=[];
function assert(pass:boolean,label:string){if(!pass)throw Error(label);checks.push(label);}
const rect=(selector:string)=>document.querySelector(selector)!.getBoundingClientRect();
const state=(status:UpdateState['status'],percent:number|null=null):UpdateState=>({status,percent,version:'1.17.77',message:status==='error'?'Не удалось скачать обновление.':null,manual:false});
let actionCount=0;
function shell(status:UpdateState['status'],percent:number|null=null){
 const action=['available','ready','error'].includes(status)?<button type="button" className="btn primary" onClick={()=>actionCount++}>{status==='ready'?'Обновить и перезапустить':status==='error'?'Проверить снова':'Скачать обновление'}</button>:null;
 flushSync(()=>root.render(<div className="app"><header className="titlebar">Лаунчер</header>
 <UpdateBannerStatus update={state(status,percent)} action={action}/>
 <div className="body"><aside className="sidebar"><nav><button className="nav-item">Чаты</button></nav><button>Играть</button></aside>
 <main className="main"><div className="page tg-page"><div className="tg-layout"><aside className="tg-side card">Список чатов</aside><section className="tg-main card"><div className="chat"><div className="chat-wrap"><div className="chat-inner">Переписка</div></div><div className="composer">Введите сообщение</div></div></section></div></div></main></div>
 <div className="dock"/><div className="toasts"/></div>));
}
const hit:ModrinthHit={project_id:'fixture',slug:'fixture',title:'Example API',description:'Lightweight and modular API providing common hooks and compatibility measures',author:'Example',downloads:100,icon_url:null,categories:[]};
function catalog(width:number){
 flushSync(()=>root.render(<div style={{width,maxWidth:'100vw',padding:'8px'}}><ul className="hits"><ModrinthHitCard hit={hit} installed={true} installing={false} disabled={false} onInstall={()=>actionCount++}/><ModrinthHitCard hit={hit} installed={false} installing={false} disabled={true} onInstall={()=>actionCount++}/></ul></div>));
 const cards=[...document.querySelectorAll('.hits li')],pills=[...document.querySelectorAll<HTMLElement>('.badge-installed')],buttons=[...document.querySelectorAll<HTMLButtonElement>('.hit-action')];
 const a=cards[0].getBoundingClientRect(),b=cards[1].getBoundingClientRect(),pill=pills[0].getBoundingClientRect(),btn=buttons[0].getBoundingClientRect(),actions=rect('.hit-actions'),expected=rect('.hits').width;
 assert(Math.abs(a.height-b.height)<1,'card heights stable '+width);
 assert(pill.width>55&&pill.width<165,'natural pill width '+width+' actual '+pill.width);
 assert(pill.left>=a.left&&pill.right<=a.right&&btn.right<=a.right,'pill/action inside '+width);
 assert(getComputedStyle(pills[1]).visibility==='hidden'&&pills[1].getAttribute('aria-hidden')==='true','placeholder hidden '+width);
 assert(!buttons[0].disabled&&buttons[1].disabled,'action permissions preserved '+width);
 assert(Math.abs(pills[1].getBoundingClientRect().width-pill.width)<1,'placeholder width stable '+width);
 if(expected>700)assert(Math.abs(pill.top+pill.height/2-(btn.top+btn.height/2))<1&&pill.right<=btn.left&&Math.abs(btn.right-actions.right)<1,'wide pill beside action '+width);
}
try{
 document.documentElement.dataset.style='winter';document.documentElement.dataset.scene='on';
 for(const theme of ['dark','light']){
  document.documentElement.dataset.theme=theme;
  shell('idle');const normal=rect('.body').top;assert(normal===rect('.titlebar').bottom,'no absent banner gap '+theme);
  const height=innerWidth<=620?68:44;let bodyTop:number|undefined;
  const cases:[UpdateState['status'],number|null][]=[['available',null],['downloading',0],['downloading',37],['downloading',100],['downloading',null],['ready',100],['error',null]];
  for(const [status,percent] of cases){
   shell(status,percent);const bar=rect('.update-banner'),body=rect('.body'),main=rect('.main');
   assert(Math.abs(bar.height-height)<1&&Math.abs(bar.top-normal)<1,'compact strip '+theme+' '+status+' '+percent);
   assert(Math.abs(body.top-(normal+height))<1&&body.bottom<=innerHeight+1,'body remains inside viewport '+theme+' '+status);
   assert(rect('.sidebar').top===body.top&&main.top===body.top,'navigation starts immediately '+theme+' '+status);
   if(innerWidth>=980)assert(rect('.composer').bottom<=body.bottom+1,'composer remains visible '+theme+' '+status);
   if(bodyTop===undefined)bodyTop=body.top;assert(Math.abs(bodyTop-body.top)<1,'stable active row '+theme+' '+status);
   if(status==='downloading'){const p=document.querySelector('progress')!;assert(p.getAttribute('value')===(percent===null?null:String(percent)),'actual progress '+theme+' '+percent);}
   if(['available','ready','error'].includes(status)){const before=actionCount;document.querySelector<HTMLButtonElement>('.update-banner .btn')!.click();assert(actionCount===before+1,'action accessible '+theme+' '+status);}
  }
  for(const w of [900,560,400,260].filter(w=>w<=innerWidth))catalog(w);
 }
 document.getElementById('results')!.textContent=JSON.stringify({pass:true,width:innerWidth,height:innerHeight,checks:checks.length});
}catch(e){document.getElementById('results')!.textContent=JSON.stringify({pass:false,width:innerWidth,height:innerHeight,error:(e as Error).message,checks});}
