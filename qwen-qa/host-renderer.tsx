import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {LocalAssistantDock} from '../src/renderer/components/LocalAssistantDock';
import {FailureAssistantButton} from '../src/renderer/components/FailureAssistantButton';
import {resetLocalAssistantAccount,useAssistantAccountBoundaryReady} from '../src/renderer/social/localAssistantAccountBoundary';
function Fixture(){
 const [account,setAccount]=useState<string|null>(null),[n,setN]=useState(0),[failure,setFailure]=useState('');
 const boundary=useAssistantAccountBoundaryReady();
 // Synthetic auth assertion only. Exactly the same account-ready Dock condition
 // as product App, no Firebase config, no credentials and no fake real login.
 return <main><h1>Isolated assistant UI fixture</h1><p id="account-state">{account?'synthetic-ready':'signed-out'}</p>
 <button onClick={async()=>{await resetLocalAssistantAccount();setN(n+1);setAccount('synthetic-'+(n+1));}}>Synthetic sign in</button>
 <button onClick={async()=>{await resetLocalAssistantAccount();setAccount(null);setFailure('');}}>Synthetic sign out</button>
 <input aria-label="Synthetic failure id" value={failure} onChange={e=>setFailure(e.target.value)}/>
 {account&&<FailureAssistantButton id={failure}/>}
 {boundary&&account&&<LocalAssistantDock accountKey={account}/>}</main>;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);
