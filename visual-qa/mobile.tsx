import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import '@fontsource-variable/inter';
import '../src/renderer/styles/tokens.css';
import '../src/renderer/styles/styles.css';
import '../src/mobile/mobile.css';
import '../src/renderer/styles/chat-composer.css';
import '../src/mobile/chatMenu.css';
import '../src/mobile/mobile-settings.css';
import '../src/renderer/styles/theme-scenes.css';
import '../src/renderer/styles/overlay-surfaces.css';
import '../src/renderer/styles/attachment-fit.css';
import '../web/assets/setting-switch.css';
import '../web/assets/setting-row-icons.css';
import './fixture-base.css';
import {MobileAppearanceProvider,MobileAppearance} from '../src/mobile/AppearancePanel';
import {applyMobileAppearance,loadMobileAppearance} from '../src/mobile/appearance';
import {ChatActionsMenu} from '../src/mobile/ChatActionsMenu';
import {NativeState,NativeChat} from './native-common';
import {installProbe} from './probe';
function Shell(){
 const [chat,setChat]=useState(false),[anchor,setAnchor]=useState<HTMLButtonElement|null>(null);
 return <div className="qa-mobile-shell"><header><h2>Android · QA</h2><button className="primary" type="button" onClick={()=>setChat(!chat)}>{chat?'Оформление':'Тестовый чат'}</button><button type="button" onClick={e=>setAnchor(e.currentTarget)}>QA: меню</button></header>
 <main>{chat?<NativeChat mobile/>:<div className="scroll settings settings-hub"><div className="settings-content settings-detail"><MobileAppearance/><NativeState/></div></div>}</main>{anchor&&<ChatActionsMenu anchor={anchor} canWatch={false} onAction={()=>setAnchor(null)} onClose={()=>setAnchor(null)}/>}
 </div>;
}
applyMobileAppearance(loadMobileAppearance());
createRoot(document.getElementById('root')!).render(<MobileAppearanceProvider><Shell/></MobileAppearanceProvider>);
installProbe();
