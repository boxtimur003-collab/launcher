import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {CatalogFilters} from '../src/renderer/components/CatalogFilters';
import {GlobalVisualControls} from '../src/renderer/components/GlobalVisualControls';
import {acceptVisualFeature,setVisualFeaturesConnected} from '../web/assets/global-visual-features.mjs';
import {DecorationSettings} from '../src/renderer/components/DecorationSettings';
import {FALLBACK_CATALOG_CATEGORIES,type CatalogSearchOptions} from '../src/shared/catalogFilters';
import '../src/renderer/styles/app.css';
import '../src/renderer/styles/tokens.css';
import '../web/assets/setting-switch.css';
import '../web/assets/setting-row-icons.css';
acceptVisualFeature('holidayGarland',false);acceptVisualFeature('servicePreview',false);setVisualFeaturesConnected(true);
function Fixture(){
 const [options,setOptions]=useState<CatalogSearchOptions>({sort:'relevance',categories:[]});
 const [hide,setHide]=useState(false);
 const [disabled,setDisabled]=useState(false);
 return <><main className="page modrinth-page" style={{padding:12}}><h1>Modrinth</h1><div className="mr-layout"><section>
 <CatalogFilters kind="mod" categories={FALLBACK_CATALOG_CATEGORIES} options={options} hideInstalled={hide} setHideInstalled={setHide} apply={setOptions} disabled={disabled}/>
 <button id="outside" onClick={()=>setDisabled(!disabled)}>Альтернативное действие</button></section>
 <aside className="card installed"><h2>Установлено (1)</h2><ul><li><span title="very-long-installed-file-name-version-1.21.11.jar">very-long-installed-file-name-version-1.21.11.jar</span><small>5 MB</small></li></ul></aside></div>
 <div style={{marginTop:80}}><DecorationSettings style="winter"/></div>
 <section id="ordinary"><GlobalVisualControls user={{uid:"member",email:"member@example.invalid",emailVerified:true}} save={()=>Promise.reject(Error("must not call"))}/></section>
 <section id="owner"><GlobalVisualControls user={{uid:"owner",email:"boxtimur003@gmail.com",emailVerified:true}} save={()=>{(window as Window & {unexpectedWrite?:boolean}).unexpectedWrite=true;return Promise.reject(Error("must not call"));}}/></section>
 </main></>;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);
