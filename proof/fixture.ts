import {checkTemporaryPermitFixture, acknowledge} from '../exact/temporaryPermit';
import {TEMP_OWNER_DIAGNOSTIC_ENABLED,diagnosticRouteFocused} from '../exact/routePolicy';
if(TEMP_OWNER_DIAGNOSTIC_ENABLED || location.origin!=='http://127.0.0.1:4197') throw Error('fixture only');
const button=document.querySelector('button')!,output=document.querySelector('output')!;
let fakeAuthCalls=0,mode='fresh';
button.addEventListener('click',async e=>{
  if(!e.isTrusted||!navigator.userActivation.isActive||!diagnosticRouteFocused())return;
  button.disabled=true;output.dataset.result='pending';
  const t=Date.now();
  const ok=await checkTemporaryPermitFixture({
    id:'0'.repeat(32),expiresAt:mode==='expired'?t-1:t+30000,now:Date.now,focused:diagnosticRouteFocused,
    swCurrent:()=>navigator.serviceWorker.controller,swActivated:c=>(c as ServiceWorker).state==='activated',acknowledge:(c,s)=>acknowledge(c as ServiceWorker,s),nonce:()=>crypto.randomUUID(),
    fetchImpl:(url,opts)=>fetch(url,opts),
  },new AbortController().signal);
  if(ok)fakeAuthCalls++;
  output.dataset.result=ok?'unexpected-allow':'denied';
  output.dataset.fakeAuthCalls=String(fakeAuthCalls);button.disabled=false;
});
(window as unknown as {setFixtureMode:(m:string)=>void}).setFixtureMode=m=>{if(m==='fresh'||m==='expired')mode=m;};
