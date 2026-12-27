import {createRoot} from 'react-dom/client';
import '../web/assets/chat-tc2.css';
import '../web/assets/theme.css';
import '../web/assets/setting-switch.css';
import '../web/assets/setting-row-icons.css';
import '../web/assets/theme-scenes.css';
import '../web/assets/overlay-surfaces.css';
void(async()=>{const old=new URLSearchParams(location.search).get('variant')==='baseline';
 const [{TcSettings}]=old?await Promise.all([import('./web-settings-baseline.mjs'),import('../web/assets/web-ui-polish.baseline.qa.css')]):await Promise.all([import('./web-settings-candidate.mjs'),import('../web/assets/web-ui-polish.css')]);
 createRoot(document.getElementById('root')!).render(<TcSettings initial="look" onClose={()=>{}}/>);
})().catch(error=>{
 const message=String(error?.message??error).slice(0,1000);
 console.error('QA web bootstrap failed:',message);
 const status=document.createElement('p');status.dataset.qaBootstrapError='true';status.textContent=message;
 document.getElementById('root')?.append(status);
});
