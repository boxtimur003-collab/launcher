import {useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {GuidanceClient,type GuidanceLease,type GuidanceAuth,type GuidanceView} from '../src/renderer/social/helpGuidance';
import {OwnGuidanceRequestSurface,OwnGuidanceSurface} from '../src/renderer/components/OwnGuidanceSurface';
const HOST='synthetic-friend', OWNER='synthetic-owner';
const role=location.pathname==='/host'?'host':location.pathname==='/owner'?'owner':null;
if(!role||location.hostname!=='127.0.0.1'||location.protocol!=='http:'||window.top!==window||location.search||location.hash)throw Error('fixture-only route');
const uid=role==='host'?HOST:OWNER;
let live:GuidanceAuth|null={uid,epoch:'fixture-'+uid};
const callbacks=new Set<()=>void>();
const lease:GuidanceLease={current:()=>live,subscribe(cb){callbacks.add(cb);return()=>{callbacks.delete(cb);};}};
async function rpc(value:object){
  if(!live)throw Error('fixture account closed');
  const response=await fetch('/rpc',{method:'POST',headers:{'Content-Type':'application/json','x-fixture-role':role!},body:JSON.stringify(value),credentials:'omit',cache:'no-store',redirect:'error'});
  if(!response.ok)throw Error('fixture rejected');return response.json();
}
function revoke(){
  live=null;for(const fn of callbacks)fn();
  // Exact synthetic account only; fixture server checks role against a fixed pair label.
  return fetch('/fixture-revoke',{method:'POST',headers:{'x-fixture-role':role!},credentials:'omit',cache:'no-store',redirect:'error'}).then(r=>{if(!r.ok)throw Error('fixture revoke failed');});
}
function UI({client}:{client:GuidanceClient}){
  const [view,setView]=useState<GuidanceView>(client.view());
  const [revoked,setRevoked]=useState(false);
  useEffect(()=>{const off=client.subscribe(setView);client.start();return()=>{off();client.close();};},[client]);
  const ctx={client,view};
  return <><h1>Локальный тест · {role==='host'?'Участник':'Помощник'}</h1>
   <p role="status" id="fixture-ready">QA · synthetic only · {view.identity.verified&&!revoked?'готов':'аккаунт закрыт'}</p>
   <OwnGuidanceRequestSurface ctx={ctx} profileUid={OWNER} acceptedFriend={true}/>
   <OwnGuidanceSurface ctx={ctx}/>
   {role==='owner'&&!revoked&&<button type="button" onClick={e=>{if(!e.nativeEvent.isTrusted)return;setRevoked(true);void revoke();}}>Отозвать тестовый аккаунт</button>}
  </>;
}
(async()=>{const client=await GuidanceClient.connect(lease,rpc);createRoot(document.getElementById('root')!).render(<UI client={client}/>);})().catch(err=>{document.body.textContent='fixture startup failed';console.error(String(err));});
