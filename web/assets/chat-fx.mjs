/** One bounded, chat-local decoration surface. Never animates behind login or settings. */
import {bubblePop,hitBubble,bindBubblePointer,makeThemeSprites,moveParticle,moveBubbles,reactBubblesToPointer,paintParticle,paintPop,particleCount,particleOutside,spawnParticle,scaleParticle,resetBubbleMotion,resolveBubblePalette,normalizeFxSpeed} from './live-fx.mjs?v=62';

export function chatFxBudget(width,height,dpr,cores,memory,combined=false,economy=false){
  const low=economy===true||(Number.isFinite(cores)&&cores>0&&cores<=4)||(Number.isFinite(memory)&&memory>0&&memory<=4);
  const limit=low?500_000:900_000;
  return {dpr:Math.min(low?1:1.15,Math.max(.35,dpr||1),Math.sqrt(limit/Math.max(1,width*height))),density:(low?.65:1)*(combined?.65:1),interval:low?42:34};
}
const GL='アイウエオカキクケコサシスセソ0123456789ABCDEF';
const FONT=19;
export function mountChatEffects(getPrefs){
  const canvas=document.createElement('canvas');
  canvas.id='tc-fx-chat';canvas.setAttribute('aria-hidden','true');
  const ctx=canvas.getContext('2d');if(!ctx)return ()=>{};
  const media=matchMedia('(prefers-reduced-motion: reduce)');
  let parent=null,viewport=null,rect=null, W=0,H=0,raf=0,timer=0,refreshTimer=0,last=0;
  let prefs=null,budget=chatFxBudget(1,1,1,0,0),baseParts=[],bubbles=[],cols=[],sprites=[],bubbleSprites=[],pops=[];
  let palette=resolveBubblePalette(),px=NaN,py=NaN,pointerAt=-Infinity,painting=false;
  const clearPointer=()=>{px=py=NaN;pointerAt=-Infinity;};
  const isActive=()=>!!rect&&!!prefs&&(!!prefs.base||prefs.bubbles)&&!media.matches&&!document.hidden;
  const halt=()=>{
    cancelAnimationFrame(raf);clearTimeout(timer);raf=timer=last=0;
    clearPointer();pops=[];resetBubbleMotion(bubbles);
    if(painting){ctx.clearRect(0,0,W,H);painting=false;}
    canvas.hidden=true;
  };
  const kick=()=>{
    if(raf||timer||!isActive())return;
    timer=setTimeout(()=>{timer=0;if(isActive())raf=requestAnimationFrame(frame);},last?Math.max(0,budget.interval-8-(performance.now()-last)):0);
  };
  const particle=(kind,anywhere=false)=>{
    const p=spawnParticle(kind,W,H,anywhere);
    scaleParticle(p,kind==='bubbles'?.72:kind==='snow'?.8:.75,H,anywhere);
    p.alpha*=.78;
    return p;
  };
  const seed=()=>{
    if(!prefs||!rect)return;
    const count=k=>Math.max(1,Math.round(particleCount(k,W,H)*budget.density));
    baseParts=[];cols=[];sprites=[];bubbles=[];bubbleSprites=[];pops=[];
    palette=resolveBubblePalette(prefs.theme,prefs.light,prefs.accent);
    if(prefs.base==='matrix')cols=Array.from({length:Math.min(60,Math.max(1,Math.round(W/FONT*budget.density)))},()=>({row:Math.random()*H/FONT,speed:3+Math.random()*5,length:5+Math.floor(Math.random()*4),seed:Math.floor(Math.random()*200)}));
    else if(prefs.base==='stars')baseParts=Array.from({length:Math.min(35,Math.max(3,Math.round(W*H/26000*budget.density)))},()=>({x:Math.random()*W,y:Math.random()*H,vx:(Math.random()-.5)*8,vy:(Math.random()-.5)*8,size:1+Math.random()*1.5,alpha:.4+Math.random()*.3}));
    else if(prefs.base){sprites=makeThemeSprites(prefs.base,prefs.light);baseParts=Array.from({length:count(prefs.base)},()=>particle(prefs.base,true));}
    if(prefs.bubbles){bubbleSprites=makeThemeSprites('bubbles',prefs.light,palette);bubbles=Array.from({length:count('bubbles')},()=>particle('bubbles',true));}
  };
  const resizeObserver=new ResizeObserver(()=>scheduleRefresh());
  const refresh=()=>{
    refreshTimer=0;
    const next=getPrefs();
    // Observe the actual message pane, not a full-window generic background.
    const msg=document.querySelector('.chat .msgs'), chat=msg?.closest('.chat');
    if(!msg||!chat||!msg.isConnected||!chat.isConnected||!next||(!next.base&&!next.bubbles)||media.matches||document.hidden||document.querySelector('.tc-settings,.modal-bg,.modal,.incoming')){
      halt();if(parent){resizeObserver.disconnect();canvas.remove();parent=viewport=null;rect=null;}return;
    }
    const bounds=msg.getBoundingClientRect(),outer=chat.getBoundingClientRect();
    if(bounds.width<2||bounds.height<2){halt();rect=null;return;}
    const sameParent=parent===chat&&viewport===msg;
    if(!sameParent){
      halt();resizeObserver.disconnect();parent=chat;viewport=msg;parent.prepend(canvas);
      resizeObserver.observe(parent);resizeObserver.observe(viewport);
    }else if(canvas.parentElement!==parent)parent.prepend(canvas);
    const changed=!sameParent||!prefs||prefs.base!==next.base||prefs.bubbles!==next.bubbles||prefs.theme!==next.theme||prefs.accent!==next.accent||prefs.light!==next.light||prefs.economy!==next.economy;
    prefs=next;rect=bounds;
    canvas.style.left=(bounds.left-outer.left-chat.clientLeft)+'px';canvas.style.top=(bounds.top-outer.top-chat.clientTop)+'px';
    canvas.style.width=bounds.width+'px';canvas.style.height=bounds.height+'px';canvas.hidden=false;
    const resized=W!==bounds.width||H!==bounds.height||changed;
    if(resized){
      W=bounds.width;H=bounds.height;budget=chatFxBudget(W,H,devicePixelRatio,navigator.hardwareConcurrency,navigator.deviceMemory,!!prefs.base&&prefs.bubbles,prefs.economy);
      canvas.width=Math.max(1,Math.floor(W*budget.dpr));canvas.height=Math.max(1,Math.floor(H*budget.dpr));ctx.setTransform(budget.dpr,0,0,budget.dpr,0,0);seed();last=0;
    }
    kick();
  };
  function scheduleRefresh(){if(!refreshTimer)refreshTimer=setTimeout(refresh,0);}
  function frame(now){
    raf=0;if(!isActive()){halt();return;}
    // Wake slightly ahead of the target compositor tick: 34ms must not
    // routinely round up to 50ms on a 60Hz display. Never paint early on
    // high-refresh displays; one pending timer/rAF, no catch-up loop.
    if(last&&now-last<budget.interval-2.5){kick();return;}
    const dt=last?Math.min(.09,(now-last)/1000):.034,motionDt=dt*normalizeFxSpeed(prefs.speed);last=now;
    ctx.clearRect(0,0,W,H);painting=true;
    if(prefs.base==='matrix'){
      ctx.font='14px ui-monospace,Consolas,monospace';const spacing=W/cols.length;
      for(let i=0;i<cols.length;i++){
        const c=cols[i];c.row+=c.speed*motionDt;const row=Math.floor(c.row);
        for(let j=0;j<c.length;j++){
          const r=row-j,y=r*FONT;if(y<0||y>H)continue;
          ctx.fillStyle=prefs.light?'#258e4a':'#48cb72';ctx.globalAlpha=(1-j/c.length)*.36;
          ctx.fillText(GL[((c.seed+r*7)%GL.length+GL.length)%GL.length],i*spacing,y);
        }
        if((row-c.length)*FONT>H)c.row=-Math.random()*10;
      }
    }else if(prefs.base==='stars'){
      ctx.fillStyle=prefs.light?'#4769a8':'#c6daff';
      for(const p of baseParts){p.x=(p.x+p.vx*motionDt+W)%W;p.y=(p.y+p.vy*motionDt+H)%H;ctx.globalAlpha=p.alpha;ctx.beginPath();ctx.arc(p.x,p.y,p.size,0,Math.PI*2);ctx.fill();}
    }else if(prefs.base){
      for(let i=0;i<baseParts.length;i++){const p=baseParts[i];moveParticle(p,motionDt);if(particleOutside(p,W,H))baseParts[i]=particle(prefs.base);else paintParticle(ctx,p,sprites,prefs.base);}
    }
    ctx.globalAlpha=1;
    if(prefs.bubbles){
      const recent=now-pointerAt<700;moveBubbles(bubbles,motionDt,dt,recent?px:NaN,recent?py:NaN,prefs.fast,performance.now());
      for(let i=0;i<bubbles.length;i++){const p=bubbles[i];if(particleOutside(p,W,H))bubbles[i]=particle('bubbles');else paintParticle(ctx,p,bubbleSprites,'bubbles');}
      pops=pops.filter(p=>paintPop(ctx,p,dt,prefs.light,palette));
    }
    kick();
  }
  const inRect=(x,y)=>!!rect&&x>=rect.left&&x<=rect.right&&y>=rect.top&&y<=rect.bottom;
  const unbind=bindBubblePointer(window,document,{
    active:()=>isActive()&&prefs.bubbles,
    point:(x,y,oldX,oldY)=>{
      if(!inRect(x,y)){clearPointer();return;}
      px=x-rect.left;py=y-rect.top;pointerAt=performance.now();
      reactBubblesToPointer(bubbles,px,py,oldX-rect.left,oldY-rect.top,prefs.fast,pointerAt);
    },
    clear:clearPointer,
    hit:(x,y)=>inRect(x,y)?bubbles[hitBubble(bubbles,x-rect.left,y-rect.top)]:undefined,
    pop:p=>{const i=bubbles.indexOf(p);if(i<0)return;if(pops.length<12)pops.push(bubblePop(p));bubbles[i]=particle('bubbles');kick();},
  });
  const visibility=()=>{if(media.matches||document.hidden)halt();scheduleRefresh();};
  const observer=new MutationObserver(records=>{
    // Message text/content changes do not require geometry or preference work.
    if(records.some(r=>Array.from(r.addedNodes).concat(Array.from(r.removedNodes)).some(n=>n===canvas||(n instanceof Element&&(n.matches('.chat,.msgs,.tc-settings,.modal-bg,.modal,.incoming')||n.querySelector('.chat,.msgs,.tc-settings,.modal-bg,.modal,.incoming'))))))scheduleRefresh();
  });
  observer.observe(document.body,{childList:true,subtree:true});
  window.addEventListener('resize',scheduleRefresh);document.addEventListener('visibilitychange',visibility);media.addEventListener('change',visibility);
  window.visualViewport?.addEventListener('resize',scheduleRefresh);
  scheduleRefresh();
  window.tcFxDispose=()=>{halt();clearTimeout(refreshTimer);observer.disconnect();resizeObserver.disconnect();unbind();canvas.remove();window.removeEventListener('resize',scheduleRefresh);document.removeEventListener('visibilitychange',visibility);media.removeEventListener('change',visibility);window.visualViewport?.removeEventListener('resize',scheduleRefresh);};
  return scheduleRefresh;
}
