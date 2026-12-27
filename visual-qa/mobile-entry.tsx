import {createRoot} from 'react-dom/client';
import '@fontsource-variable/inter';
import '../src/renderer/styles/tokens.css';
import '../src/renderer/styles/styles.css';
import '../src/mobile/mobile.css';
import '../src/renderer/styles/theme-scenes.css';
import '../src/renderer/styles/overlay-surfaces.css';
import '../src/renderer/styles/attachment-fit.css';
import '../web/assets/setting-switch.css';
import '../web/assets/setting-row-icons.css';
import {initializeFixture} from './stubs';
initializeFixture();
void(async()=>{const old=new URLSearchParams(location.search).get('variant')==='baseline';
 const [{MobileAppearanceProvider},{SettingsTab}]=old?await Promise.all([import('../src/mobile/AppearancePanel.baseline.qa'),import('../src/mobile/SettingsTab.baseline.qa')]):await Promise.all([import('../src/mobile/AppearancePanel'),import('../src/mobile/SettingsTab')]);
 createRoot(document.getElementById('root')!).render(<div className="app"><main><MobileAppearanceProvider><SettingsTab/></MobileAppearanceProvider></main></div>);})();

