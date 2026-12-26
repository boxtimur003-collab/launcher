/** Synthetic transport + actual product React surface/client. No Firebase, IPC,
 * external site, OS capability or test API that grants a session. */
import {useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {GuidanceClient,type GuidanceLease,type GuidanceView} from '../src/renderer/social/helpGuidance';
import {OwnGuidanceRequestSurface,OwnGuidanceSurface} from '../src/renderer/components/OwnGuidanceSurface';
import './browser-fixture.css';
const role=location.pathname==='/host'?'host':location.pathname==='/owner'?'owner':null;
if(!role||location.hostname!=='127.0.0.1'||location.protocol!=='http:')throw Error('Local guidance fixture only');
const uid=role==='host'?'synthetic-friend':'synthetic-owner',ownerUid='synthetic-owner';
const lease:GuidanceLease={current:()=>({uid,epoch:role+'-'+epoch}),subscribe:()=>()=>undefined};
const epoch=crypto.randomUUID();
const rpc=async (data:object)=>{const response=await fetch('/rpc',{method:'POST',redirect:'error',credentials:'omit',cache:'no-store',headers:{'Content-Type':'application/json','Authorization':'Bearer qa-only-'+role},body:JSON.stringify(data)});if(!response.ok)throw Error('synthetic broker rejected');return response.json();};
declare global {interface Window{fixtureView?:()=>{verified:boolean;phase:string|null;local:string;pending:boolean;surface:unknown;remoteSurface:unknown};}}
function Fixture({client}:{client:GuidanceClient}){const [view,setView]=useState<GuidanceView>(client.view()),[local,setLocal]=useState(0);
 useEffect(()=>{const off=client.subscribe(setView);client.start();return()=>{off();client.close();};},[client]);
 useEffect(()=>{window.fixtureView=()=>({verified:view.identity.verified,phase:view.snapshot?.phase??null,local:view.local,pending:view.pending,surface:view.surface,remoteSurface:view.remoteSurface?{marker:view.remoteSurface.marker,selected:view.remoteSurface.selected,expiresAt:view.remoteSurface.expiresAt}:null});return()=>{delete window.fixtureView;};},[view]);
 const ctx=view.identity.verified?{client,view}:null;
 return <main><header><h1>Timor Launcher · изолированная QA</h1><p>{role==='host'?'Устройство друга':'Устройство владельца'} · только синтетические аккаунты</p></header>
 <section className="card"><h2>Профиль владельца</h2><OwnGuidanceRequestSurface ctx={ctx} profileUid={ownerUid} acceptedFriend={true}/><p>Обычная локальная кнопка не доступна удалённо.</p><button className="btn" onClick={()=>setLocal(x=>x+1)}>Локальное действие</button><output aria-label="Локальные действия">{local}</output></section>
 <OwnGuidanceSurface ctx={ctx}/></main>;
}
void GuidanceClient.connect(lease,rpc).then(client=>createRoot(document.getElementById('root')!).render(<Fixture client={client}/>),()=>{document.getElementById('root')!.textContent='QA_REGISTRATION_FAILED';});
