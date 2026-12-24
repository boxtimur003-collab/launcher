import React from 'react';
import {createRoot} from 'react-dom/client';
import {StyleFx} from '../../src/renderer/components/StyleFx';
import {mountAmbientActivity} from '../../src/renderer/ambientPerformance';
import '../../src/renderer/styles/styles.css';

const win = window as Window & {qa?: unknown};
const errors:string[]=[];
window.addEventListener('error',event=>errors.push(String(event.message)));
window.addEventListener('unhandledrejection',event=>errors.push(String(event.reason)));
const originalClear = CanvasRenderingContext2D.prototype.clearRect;
const originalDraw = CanvasRenderingContext2D.prototype.drawImage;
let centers: {x:number;y:number}[] = [], frames=0, moves=0, clicks=0, popPaints=0;
const originalStroke = CanvasRenderingContext2D.prototype.stroke;
const isFx = (ctx:CanvasRenderingContext2D) => ctx.canvas.classList.contains('style-fx');
CanvasRenderingContext2D.prototype.clearRect=function(...args:Parameters<typeof originalClear>){
 if(isFx(this)){centers=[];frames++;}
 return originalClear.apply(this,args);
};
CanvasRenderingContext2D.prototype.drawImage=function(...args:unknown[]){
 if(isFx(this)){
  const matrix=this.getTransform();
  const scale=this.canvas.width/window.innerWidth;
  centers.push({x:matrix.e/scale,y:matrix.f/scale});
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
function render(fast:boolean){
 root.render(<><div className="qa-surface"><button id="qa-button" onClick={()=>clicks++}>Control</button></div><StyleFx key={String(fast)} kind="bubbles" speed={.5} fast={fast}/></>);
}
win.qa={render,resetSeed(){seed=123456;},snapshot:()=>({centers:[...centers],frames,moves,clicks,popPaints,active:document.documentElement.dataset.ambientActive,focus:document.hasFocus(),hidden:document.hidden,reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches,canvasPresent:!!document.querySelector('.style-fx'),canvasVisibility:document.querySelector('.style-fx')?getComputedStyle(document.querySelector('.style-fx')!).visibility:null,errors:[...errors]})};
render(false);
