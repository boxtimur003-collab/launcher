import {useEffect,useState} from 'react';
import {onIdTokenChanged,type User} from 'firebase/auth';
import {auth} from '../social/firebase';
import {saveVisualFeature} from '../social/visualFeatures';
import {GlobalVisualControls} from './GlobalVisualControls';
const ownerView=(u:User|null)=>u?{uid:u.uid,email:u.email,emailVerified:u.emailVerified}:null;
export function GlobalVisualSettings():JSX.Element|null{
  const [user,setUser]=useState(()=>ownerView(auth.currentUser));
  useEffect(()=>onIdTokenChanged(auth,u=>setUser(ownerView(u))),[]);
  return <GlobalVisualControls key={user?.uid??'signed-out'} user={user} save={saveVisualFeature}/>;
}
