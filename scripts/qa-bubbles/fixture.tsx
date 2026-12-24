import React from 'react';
import {createRoot} from 'react-dom/client';
import {ChatScroll} from '../../src/renderer/components/ChatScroll';
import {styleFx} from '../../src/shared/styles';
import {mountAmbientActivity} from '../../src/renderer/ambientPerformance';
import '../../src/renderer/styles/tokens.css';
import '../../src/renderer/styles/app.css';
import '../../src/renderer/styles/telegram.css';
import '../../src/renderer/styles/styles.css';

const win = window as Window & {qa?: unknown};
const errors:string[]=[];
window.addEventListener('error',event=>errors.push(String(event.message)));
window.addEventListener('unhandledrejection',event=>errors.push(String(event.reason)));
const originalClear = CanvasRenderingContext2D.prototype.clearRect;
const originalDraw = CanvasRenderingContext2D.prototype.drawImage;
let centers: {x:number;y:number}[] = [], frames=0, moves=0, clicks=0, popPaints=0;
const originalStroke = CanvasRenderingContext2D.prototype.stroke;
const isFx = (ctx:CanvasRenderingContext2D) => ctx.canvas.classList.contains('style-fx-chat');
CanvasRenderingContext2D.prototype.clearRect=function(...args:Parameters<typeof originalClear>){
 if(isFx(this)){centers=[];frames++;}
 return originalClear.apply(this,args);
};
CanvasRenderingContext2D.prototype.drawImage=function(...args:unknown[]){
 if(isFx(this)){
  const matrix=this.getTransform();
  const rect=this.canvas.getBoundingClientRect();
  const scale=this.canvas.width/Math.max(1,rect.width);
  centers.push({x:rect.left+matrix.e/scale,y:rect.top+matrix.f/scale});
 }
 return Reflect.apply(originalDraw,this,args);
};
CanvasRenderingContext2D.prototype.stroke=function(...args:unknown[]){
 if(isFx(this))popPaints++;
 return Reflect.apply(originalStroke,this,args);
};
window.addEventListener('pointermove',()=>moves++,{passive:true,capture:true});
document.documentElement.dataset.motion='on';
document.documentElement.dataset.style='bubbles';
mountAmbientActivity(window,document);
const root=createRoot(document.getElementById('qa-root')!);
let seed=123456;
const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
Math.random=rnd;
let revision=0;
function render(fast:boolean,combined=false){
 document.documentElement.dataset.style=combined?'winter':'bubbles';
 localStorage.setItem('timor.fx.chatBackground','bubbles');
 localStorage.setItem('timor.fx.chatFast',String(fast));
 localStorage.setItem('timor.fx.liveByStyle',JSON.stringify({winter:combined,bubbles:false}));
 localStorage.setItem('timor.fx.speedByStyle',JSON.stringify({winter:.5,bubbles:.5}));
 window.dispatchEvent(new Event('timor:fx-preference'));
 root.render(<section className="qa-chat chat card"><ChatScroll key={String(++revision)} className="chat-list" chatKey="synthetic" mine={false}>
   <button id="qa-button" style={{position:'absolute',top:14,left:16}} onClick={()=>clicks++}>Control</button>
   <div className="qa-message">Synthetic message</div>
 </ChatScroll></section>);
}
win.qa={render,resetSeed(){seed=123456;},snapshot:()=>{
 const canvas=document.querySelector<HTMLCanvasElement>('.style-fx-chat'),r=canvas?.getBoundingClientRect();
 return {centers:[...centers],frames,moves,clicks,popPaints,active:document.documentElement.dataset.ambientActive,focus:document.hasFocus(),hidden:document.hidden,reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches,canvasPresent:!!canvas,canvasVisibility:canvas?getComputedStyle(canvas).visibility:null,errors:[...errors],scopedCanvasCount:document.querySelectorAll('.style-fx-chat').length,allCanvasCount:document.querySelectorAll('.style-fx').length,canvasParent:canvas?.parentElement?.className,canvasRect:r&&{x:r.x,y:r.y,width:r.width,height:r.height},backingPixels:canvas?canvas.width*canvas.height:0,wall:document.querySelector('.chat-wrap')?.getAttribute('data-chat-wall'),staticBubbleTheme:styleFx('bubbles')===null};
}};
render(false);
